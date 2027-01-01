import type { XZ } from '../../../../../core/data.ts';
import type { Markers } from '../../../fx.ts';
import { distance } from '../../../controls/units.ts';
import { dist, type Path } from '../../../graph.ts';
import { clamp, toward } from '../../../packs/jobs/rules.ts';
import { along, keeperOf, sameLayout } from '../../../play-world/patrol/keeper.ts';
import { bare } from '../chain/cast.ts';
import { plainChase } from '../common.ts';
import type { CaseRun, Chase, MarkOpts, Scene, Suspect } from '../contract.ts';
import type { Ground } from './plans.ts';
import { endOf, line, part, ptsOf, streetsOf } from './streets.ts';

export const groundOf = (sc: Scene): Ground => ({ atlas: sc.atlas, routes: sc.routes, rng: sc.rng, me: sc.me, place: sc.spec.place, home: sc.sh.c.start.center, seen: (p) => sc.seen(p), shy: !!keeperOf(sc.sh) });

export function planned<P>(sc: Scene, plan: (w: Ground) => P | null, make: (sc: Scene, p: P) => CaseRun | null): CaseRun {
  let run: CaseRun = { start() {}, tick() {} };
  return {
    start() { const p = sameLayout(sc.sh, 'plan', () => plan(groundOf(sc))); run = (p && make(sc, p)) || plainChase(sc); run.start(); },
    tick: (dt) => run.tick(dt),
    bars: () => run.bars?.() ?? [],
    hint: () => run.hint?.() ?? '',
    act: { label: () => run.act?.label() ?? '', ready: () => !!run.act?.ready(), run: () => run.act?.run(), refusal: () => run.act?.refusal?.() ?? '' },
    paint: (fx) => run.paint?.(fx),
    pilot: (bold) => run.pilot?.(bold) ?? null,
  };
}

export class Marks {
  private offs = new Map<string, () => void>();
  private sc: Scene;
  constructor(sc: Scene) { this.sc = sc; sc.onEnd(() => this.clear()); }
  set(key: string, at: XZ | (() => XZ), o: MarkOpts) { this.drop(key); this.offs.set(key, this.sc.mark(at, o)); }
  drop(key: string) { this.offs.get(key)?.(); this.offs.delete(key); }
  clear() { for (const f of this.offs.values()) f(); this.offs.clear(); }
}

export class Track {
  path: Path;
  s: number;
    off = 0;
    stuck = 0;
  private mark = 0;
  private sc: Scene; private q: Suspect; private rest = 0; private idle = 0; private final: boolean;

  constructor(sc: Scene, q: Suspect, path: Path, o: { final?: boolean } = {}) {
    this.sc = sc; this.q = q; this.path = path; this.final = !!o.final;
    this.s = this.mark = path.project(q.at, 0, 150).s;
  }
  get left() { return Math.max(0, this.path.length - this.s); }
  get done() { return this.left < 22 || dist(this.q.at, endOf(this.path)) < 22; }
  onward() { return part(this.path, this.s); }

  go(speed: number) { this.q.d.speed = speed; this.q.d.go(this.onward(), { final: this.final }); this.rest = 5; this.idle = 0; }

  detour(): Path | null {
    const d = this.q.d;
    return this.off > 25 && d.routed && d.state === 'drive' && d.path !== this.path ? d.path : null;
  }
  adopt(path: Path) { this.path = path; this.s = this.mark = path.project(this.q.at).s; this.off = this.stuck = 0; this.rest = 5; }

  tick(dt: number) {
    const hit = this.path.project(this.q.at, Math.max(0, this.s - 30), this.s + 150);
    this.off = hit.d;
    if (hit.d > 60) { const wide = this.path.project(this.q.at, this.s, this.s + 400); if (wide.d < 30) { this.s = wide.s; this.off = wide.d; } else this.stuck += dt; return; }
    this.s = Math.max(this.s, hit.s);
    if (this.s > this.mark + 6) { this.mark = this.s; this.stuck = 0; } else this.stuck += dt;
  }

  keep(dt: number, chase?: Chase | null) {
    const d = this.q.d;
    this.rest -= dt;
    if (this.q.grip?.busy || (this.q.grip?.holding ?? 0) > 0) { this.idle = 0; return; }
    this.idle = d.speed > 3 && Math.abs(this.q.v.speed) < 1 ? this.idle + dt : 0;
    if (this.rest > 0 || this.left < 40) return;
    const lost = !d.routed || d.state !== 'drive' || d.arrived || this.idle > 9;
    if (!lost) return;
    this.rest = 8; this.idle = 0;
    let way = this.onward();
    if (this.off > 25) {
      const back = streetsOf(this.sc.atlas.roads).way(this.q.at, this.path.sample(this.s + 80).at);
      if (back) way = line([...ptsOf(back), ...ptsOf(part(this.path, this.s + 80))]);
    }
    if (chase) chase.reroute(way); else d.go(way, { final: this.final });
  }
}

export class Ribbon {
  private pts: XZ[] = [];
  private k = 0;
  path: Path; private color: string;
  constructor(path: Path, color: string) { this.path = path; this.color = color; }
  draw(fx: Markers, dt: number, on: boolean, from: number, len = 90) {
    this.k = toward(this.k, on ? 1 : 0, dt * 2);
    if (this.k <= 0.02) return;
    const a = Math.floor(Math.max(0, from) / 10) * 10, b = Math.min(this.path.length, a + len * this.k);
    this.pts.length = 0;
    for (let s = a; s <= b; s += 10) this.pts.push(this.path.sample(s).at);
    if (this.pts.length > 1) fx.guide(this.pts, this.color, 2.4, a);
  }
}

export function spawnOn(sc: Scene, path: Path, who: 'main' | 'partner', tries: number[]): Suspect | null {
  const was = keeperOf(sc.sh)?.spot(who);
  if (was) return sc.suspect(was.at, was.yaw, who);
  const spots = tries.map((s) => sc.routes.laneOn(path, clamp(s, 0, path.length)));
  const hidden = spots.find((q) => !sc.seen(q.at)), on = hidden || !keeperOf(sc.sh) ? tries[0] : along(sc.sh, sc.routes, path, tries[0], who, 100);
  const spot = hidden ?? (on !== tries[0] ? sc.routes.laneOn(path, on) : spots.reduce((a, b) => (dist(b.at, sc.me) > dist(a.at, sc.me) ? b : a)));
  return sc.suspect(spot.at, spot.yaw, who);
}

export const metres = (d: number) => distance(Math.max(0, d));
export const secs = (t: number) => `${Math.max(0, Math.ceil(t))}s`;
export const nameOf = (q: Suspect) => bare(q.who.name);

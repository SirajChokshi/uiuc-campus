import type { XZ } from '../../../../core/data.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist, type Path } from '../../graph.ts';
import type { Env } from '../../packs/encounters/common.ts';
import { line, type Rng } from '../../packs/encounters/layout.ts';
import { Bowling } from '../../packs/encounters/spill.ts';
import { xz, type Person, type Rover, type Stage } from '../../packs/encounters/stage.ts';
import { clearStretch, stretchNear } from '../../play-fix/road/fixes.ts';
import { quiet, rackNear } from './cones.ts';
import { thin } from './course.ts';
import { ahead, claim, claimed, earlyOf, placeKey, Scene } from './scene.ts';
import { variantAllowed } from '../../peaceful-encounters/rules.ts';

export function wayTo(e: Env, from: XZ, to: XZ): Path | null {
  const pts = e.route?.(from, to, 'drive') ?? [];
  return pts.length > 1 ? line(pts) : e.sites.graph('legal').route(from, to);
}

export function coneSpot(st: Stage, way: Path, s: number) {
  const { host } = st, old = rackNear(host, way.sample(s).at);
  if (old) { const q = way.project(old); if (q.d < 4 && q.s > 40 && q.s < way.length - 30) return q.s; }
  const first = stretchNear(host.sites, way, s);
  if (quiet(host, way.sample(first).at)) return first;
  for (let k = 12; k <= 96; k += 12) for (const at of [first + k, first - k]) {
    if (at > 60 && at < way.length - 40 && clearStretch(host.sites, way, at) && quiet(host, way.sample(at).at)) return at;
  }
  return first;
}

export interface Ride {
  sc: Scene;
  alley: Bowling[];
  chosen(): void;
}

interface Hail { k: { walk: XZ; lane: XZ }; drop: XZ; to: { at: XZ }; ride: { wild: boolean } }

export function waiting<L extends Hail>(e: Env): L | null {
  if (earlyOf(e) || e.mode !== 'car') return null;
  for (const sc of Scene.resting(e.sites, 'lift')) {
    const p = sc.get<Person>('rider'), l = sc.memo.l as L;
    if (!p || dist(p.pos, l.k.walk) > 8) continue;
    const d = dist(e.at, l.k.walk);
    if (d > 40 && d < 220 && ahead(e.at, e.yaw, l.k.walk) > 0.6) return claim({ ...l }, sc);
  }
  return null;
}

export function ride(st: Stage, e: Env, l: Hail, make: () => Person): Ride & { p: Person } {
  const { drop, ride: { wild } } = l, from = l.k.lane, to = l.to.at;
  let sc = claimed(l);
  if (!sc || Scene.of(st) !== sc) {
    sc = new Scene(st, 'lift', { key: placeKey('lift', from), area: { at: from, r: 6 }, layout: wild ? 'wild' : 'calm' }, e.rng);
    sc.person('rider', make());
    sc.memo.l = l;
    sc.memo.way = wayTo(e, from, drop);
  }
  const S = sc, p = S.get<Person>('rider')!, way = S.memo.way as Path | null;
  S.follow();
  p.play('wave');
  const alley: Bowling[] = [];
  if (wild && way && way.length > 200 && !earlyOf(e) && variantAllowed('lift', 'cones')) {
    let last = -Infinity;
    for (const k of [0.4, 0.7]) {
      const s = Math.max(coneSpot(st, way, way.length * k), last + 60);
      last = s;
      alley.push(new Bowling(st, way, s, e.rng));
    }
    st.every(() => { for (const a of alley) a.tend(); });
  }
  S.closed = () => { for (const a of alley) a.clear(); };
  S.rest = (how) => {
    for (const a of alley) a.clear();
    if (!S.has('rider')) return;
    if (p.hidden) { S.remove('rider'); return; }
    if (how === 'won') { p.play('wave'); S.walkOff('rider', 3, dist(p.pos, to) < 150 ? to : undefined); }
    else S.walkOff('rider', how === 'lost' ? 0.8 : 0.5);
  };
  return {
    sc: S, p, alley,
    chosen() { S.hold(); for (const a of alley) a.hold(); if (way) thin(st.ctx, S.set, way, 0.7); },
  };
}

export interface Match { sc: Scene; chosen(): void }

export function match(st: Stage, v: Vehicle, r: Rover, course: Path, rng: Rng): Match {
  const from = course.sample(0).at;
  const sc = new Scene(st, 'challenge', { key: placeKey('challenge', from), area: { at: from, r: 6 }, layout: v.kind }, rng);
  sc.car('rival', v);
  sc.follow();
  const calm = () => thin(st.ctx, sc.set, course, 0.3, 0.5, true);
  calm();
  sc.rest = (how) => {
    if (!sc.has('rival')) return;
    if (how === 'won') {
      r.want = 0; v.honk?.();
      sc.leave('rival', 8);
      st.after(dist(xz(v), st.host.here) < 60 ? 2.5 : 0.5, () => sc.driveAway('rival', r));
    } else sc.driveAway('rival', r);
  };
  return { sc, chosen() { sc.hold(); calm(); } };
}

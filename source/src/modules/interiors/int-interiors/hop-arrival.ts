import { wrapAngle, yawForward } from '../../../core/geo.ts';
import { RAPIER } from '../../../core/physics.ts';
import { gap, levelOf, roomIn, type HeroHop, type HeroSpec, type Place } from '../hero-spec.ts';

const EYE = 1.45;
const CLEAR = 2;
const GAIN = 1.5;
const FAR = 8, TURNS = 24;
const SAME_DOOR = 2.5;

const climbs = (k: HeroHop) => (k.kind === 'stairs' || k.kind === 'elevator') && k.at.level !== k.to.level;
const same = (a: Place, b: Place) => a.level === b.level && gap(a.at, b.at) < 0.01 && Math.abs(wrapAngle(a.yaw - b.yaw)) < 0.01;

export function derived(spec: HeroSpec, k: HeroHop): boolean {
  if (k.leave) return false;
  for (const o of spec.hops) {
    if (o === k) return false;
    if (!o.leave && o.id === k.id && o.at.level === k.to.level && o.to.level === k.at.level && gap(o.to.at, k.at.at) < 0.01 && gap(o.at.at, k.to.at) < 0.01) return true;
  }
  return false;
}

const handed = new WeakMap<HeroSpec, Place>();

export function stepOff(spec: HeroSpec, k: HeroHop): Place {
  let best: HeroHop | undefined, score = Infinity;
  for (const o of spec.hops) {
    if (o.leave || o.kind !== k.kind || o.to.level !== k.at.level || derived(spec, o)) continue;
    const d = gap(o.to.at, k.at.at);
    if (d > SAME_DOOR || Math.abs(o.to.y - k.at.y) > 0.5) continue;
    const s = d - (o.at.level === k.to.level ? 1 : 0);
    if (s < score) { score = s; best = o; }
  }
  return best ? best.to : { ...k.at, yaw: wrapAngle(k.at.yaw + Math.PI) };
}

export function handIn(spec: HeroSpec, to: Place): Place {
  const authored = spec.hops.some((o) => o.to === to && !o.leave && !derived(spec, o));
  if (authored || to === spec.spawn || spec.exits.some((x) => x.inside === to)) handed.delete(spec);
  else handed.set(spec, to);
  return to;
}

function guessed(spec: HeroSpec, p: Place): boolean {
  const h = handed.get(spec);
  if (h) { handed.delete(spec); if (same(h, p)) return true; }
  for (const k of spec.hops) {
    if (!climbs(k)) continue;
    if (!k.leave) { if (k.to === p) return derived(spec, k); continue; }
    const [fx, fz] = yawForward(k.at.yaw);
    if (same(p, { ...k.at, at: [k.at.at[0] - fx * 0.4, k.at.at[1] - fz * 0.4], yaw: wrapAngle(k.at.yaw + Math.PI) })) return true;
  }
  return false;
}

export type Sight = (yaw: number) => number;

export function openHeading(yaw: number, sight: Sight): number {
  const now = sight(yaw);
  if (now >= CLEAR) return yaw;
  const step = (Math.PI * 2) / TURNS, ring = [now];
  for (let i = 1; i < TURNS; i++) ring.push(sight(yaw + i * step));
  let best = 0, score = -Infinity;
  for (let i = 1; i < TURNS; i++) {
    const d = ring[i];
    if (d < Math.max(CLEAR, now + GAIN)) continue;
    const wide = Math.min(ring[i - 1], ring[(i + 1) % TURNS], 4);
    const s = Math.min(d, 6) + wide * 0.5 + Math.cos(i * step - Math.PI) * 1.5;
    if (s > score) { score = s; best = i; }
  }
  return best ? wrapAngle(yaw + best * step) : yaw;
}

export function faceOpen(h: { spec: HeroSpec; colliders: readonly RAPIER.Collider[] }, p: Place): Place {
  if (!guessed(h.spec, p) || !h.colliders.length) return p;
  const l = levelOf(h.spec, p.level), ray = new RAPIER.Ray({ x: p.at[0], y: p.y + EYE, z: p.at[1] }, { x: 0, y: 0, z: -1 });
  const inside = !!l && !!roomIn(l, ...p.at);
  const yaw = openHeading(p.yaw, (a) => {
    const [fx, fz] = yawForward(a);
    ray.dir = { x: fx, y: 0, z: fz };
    let d = FAR;
    for (const c of h.colliders) { const t = c.castRay(ray, d, true); if (t >= 0 && t < d) d = t; }
    const out = (t: number) => !roomIn(l!, p.at[0] + fx * t, p.at[1] + fz * t);
    if (inside) for (let t = 0.5; t < d; t += 0.5) if (out(t) && out(t + 0.5)) return t - 0.5;
    return d;
  });
  return yaw === p.yaw ? p : { ...p, yaw };
}

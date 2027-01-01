import { yawForward } from '../../../core/geo.ts';
import { GROUP, groups, RAPIER, type Physics } from '../../../core/physics.ts';

const DOWN = { x: 0, y: -1, z: 0 }, UP = { x: 0, y: 1, z: 0 };
const FLOOR = GROUP.ground | GROUP.static;
const SOLID = groups(GROUP.all, GROUP.static | GROUP.prop | GROUP.vehicle);
const RAISED = 0.8;
const HIGHEST = 4;
const BELOW = 3;
const STEP = 0.8;
const ROOM = 2;

export interface DeckWorld {
  physics: Physics;
  ground(x: number, z: number, near: number): number;
  allowed(x: number, y: number, z: number): boolean;
  inside(x: number, y: number, z: number): boolean;
}
export interface Rider { x: number; y: number; z: number; yaw: number; hw: number; hl: number; h: number; body?: RAPIER.RigidBody | null }
export interface DeckSpot { x: number; y: number; z: number }

const floorAt = (p: Physics, x: number, from: number, z: number, reach: number) => {
  const hit = p.raycast({ x, y: from, z }, DOWN, reach, FLOOR);
  return hit && hit.dist > 0.01 && hit.normal.y > 0.8 ? hit.point.y : NaN;
};

function at(x: number, z: number, yaw: number, ahead: number, side: number): [number, number] {
  const [fx, fz] = yawForward(yaw);
  return [x + fx * ahead - fz * side, z + fz * ahead + fx * side];
}
const CORNERS = [[0.85, 0.85], [0.85, -0.85], [-0.85, 0.85], [-0.85, -0.85]] as const;

function blocked(w: DeckWorld, r: Rider, x: number, y: number, z: number, hl: number) {
  const half = Math.max(0.5, (r.h - 0.5) / 2);
  return !!w.physics.world.intersectionWithShape({ x, y: y + 0.5 + half, z }, { x: 0, y: Math.sin(r.yaw / 2), z: 0, w: Math.cos(r.yaw / 2) }, new RAPIER.Cuboid(r.hw, half, hl), RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, SOLID, undefined, r.body ?? undefined);
}

function open(w: DeckWorld, r: Rider, x: number, y: number, z: number, dir: number, slope: number) {
  const far = r.hl + ROOM, [ex, ez] = at(x, z, r.yaw, dir * far, 0);
  const want = y + dir * slope * far, e = floorAt(w.physics, ex, want + 1, ez, 2);
  if (!(Math.abs(e - want) < 0.35)) return false;
  const [mx, mz] = at(x, z, r.yaw, dir * (r.hl + ROOM / 2), 0);
  return !blocked(w, r, mx, Math.max(y, e), mz, ROOM / 2);
}

function fits(w: DeckWorld, r: Rider, x: number, z: number, level: number) {
  const y = floorAt(w.physics, x, level + STEP + 0.4, z, 2 * STEP + 0.4);
  if (!(Math.abs(y - level) <= STEP) || !w.allowed(x, y, z)) return NaN;
  const q = CORNERS.map(([a, b]) => { const [px, pz] = at(x, z, r.yaw, a * r.hl, b * r.hw); return floorAt(w.physics, px, y + 1, pz, 2); });
  const front = (q[0] + q[1]) / 2, back = (q[2] + q[3]) / 2, left = (q[0] + q[2]) / 2, right = (q[1] + q[3]) / 2;
  const slope = (front - back) / (1.7 * r.hl), lean = (left - right) / (1.7 * r.hw);
  if (!(Math.abs(slope) < 0.2 && Math.abs(lean) < 0.15 && Math.abs((front + back) / 2 - y) < 0.15 && Math.abs(q[0] + q[3] - q[1] - q[2]) < 0.2)) return NaN;
  const top = Math.max(y, ...q);
  if (blocked(w, r, x, top, z, r.hl) || w.inside(x, y, z)) return NaN;
  return open(w, r, x, y, z, 1, slope) || open(w, r, x, y, z, -1, slope) ? top : NaN;
}

function broad(p: Physics, x: number, y: number, z: number) {
  let n = 0;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    if (Math.abs(floorAt(p, x + Math.cos(a) * 4, y + 1.5, z + Math.sin(a) * 4, 3) - y) < 1.2) n++;
  }
  return n >= 5;
}

export function raisedUnder(w: DeckWorld, r: Rider) {
  const g = w.ground(r.x, r.z, r.y);
  if (!(r.y - g > RAISED)) return NaN;
  const level = floorAt(w.physics, r.x, r.y + 0.5, r.z, BELOW + Math.max(0, r.h - 1.5) + 0.5);
  return level - g > RAISED ? level : NaN;
}

export function isDeck(w: DeckWorld, r: Rider, level: number) {
  return level - w.ground(r.x, r.z, r.y) <= HIGHEST && broad(w.physics, r.x, level, r.z);
}

export function onDeck(w: DeckWorld, r: Rider, level: number): DeckSpot | null {
  if (!isDeck(w, r, level)) return null;
  const here = fits(w, r, r.x, r.z, level);
  if (!Number.isNaN(here)) return { x: r.x, y: here, z: r.z };
  for (let d = 2; d <= 12; d += 2) for (let i = 0; i < 12; i++) {
    const x = r.x + Math.cos(i * 0.5236) * d, z = r.z + Math.sin(i * 0.5236) * d, y = fits(w, r, x, z, level);
    if (!Number.isNaN(y)) return { x, y, z };
  }
  return null;
}

export function buried(w: DeckWorld, r: Rider, level: number, x: number, z: number, yaw: number) {
  const g = w.ground(x, z, r.y);
  if (!(level - g > RAISED)) return false;
  const s = w.physics.raycast({ x, y: g + 1.5, z }, DOWN, 4, FLOOR), y = s && s.point.y > g ? s.point.y : g;
  const low = Math.max(2.6, r.h + 0.8);
  for (const [px, pz] of [[x, z] as [number, number], ...CORNERS.map(([a, b]) => at(x, z, yaw, a * r.hl, b * r.hw))]) {
    const hit = w.physics.raycast({ x: px, y: y + 0.3, z: pz }, UP, low, FLOOR);
    if (hit && hit.point.y < level + 0.5) return true;
  }
  return w.inside(x, y, z);
}

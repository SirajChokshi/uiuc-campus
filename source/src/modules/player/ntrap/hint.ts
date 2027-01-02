import { yawForward } from '../../../core/geo.ts';
import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { onBandTower } from './band-tower.ts';

const NEAR = 2.5;
const PATIENCE = 2.5;
const AGAIN = 6;
const CELL = 0.4, RISE = 0.45, LOW = 0.5, HIGH = 1.7, R = 0.22;
const ENOUGH = 160, ENOUGH_INDOORS = 30;
const ID = { x: 0, y: 0, z: 0, w: 1 };
const FLAGS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const MASK = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.prop | GROUP.vehicle);
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function shutIn(physics: Physics, p: V3, indoors = false): boolean {
  if (onBandTower(physics, p.x, p.y, p.z)) return false;
  const w = physics.world, pred = indoors ? (c: RAPIER.Collider) => c !== physics.ground : undefined;
  const shape = new RAPIER.Capsule((HIGH - LOW) / 2 - R, R), mid = (LOW + HIGH) / 2;
  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  if (w.intersectionWithShape({ x: p.x, y: p.y + mid, z: p.z }, ID, shape, FLAGS, MASK, undefined, undefined, pred)) return false;
  const cells: [number, number, number][] = [[0, 0, p.y]], seen = new Set([0]);
  for (let k = 0; k < cells.length; k++) {
    const [i, j, y] = cells[k], x = p.x + i * CELL, z = p.z + j * CELL;
    for (const [a, b] of SIDES) {
      const u = i + a, v = j + b, key = u * 4096 + v;
      if (seen.has(key)) continue;
      if (w.castShape({ x, y: y + mid, z }, ID, { x: a, y: 0, z: b }, shape, 0, CELL, true, FLAGS, MASK, undefined, undefined, pred)) continue;
      ray.origin.x = p.x + u * CELL + 0.013; ray.origin.y = y + RISE; ray.origin.z = p.z + v * CELL + 0.011;
      const hit = w.castRay(ray, RISE * 2, true, FLAGS, MASK, undefined, undefined, pred);
      if (!hit) return false;
      if (hit.timeOfImpact <= 0) continue;
      const ny = y + RISE - hit.timeOfImpact;
      if (Math.abs(ny - y) > 0.02 && w.intersectionWithShape({ x: p.x + u * CELL, y: ny + mid, z: p.z + v * CELL }, ID, shape, FLAGS, MASK, undefined, undefined, pred)) continue;
      seen.add(key);
      if (cells.push([u, v, ny]) >= (indoors ? ENOUGH_INDOORS : ENOUGH)) return false;
    }
  }
  return true;
}

export class StuckHint {
  shown = false;
  private ctx: Ctx;
  private at: V3 = { x: 0, y: 0, z: 0 };
  private tried = 0;
  private ways = 0;
  private wait = 0;

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    ctx.interactions.add({ action: 'unstick', at: null, label: 'Get unstuck', enabled: () => this.shown, run: () => {} });
    ctx.physics.beforeStep.add((dt) => this.update(dt));
  }

  private reset(p: V3) {
    this.at.x = p.x; this.at.y = p.y; this.at.z = p.z;
    this.tried = this.ways = this.wait = 0;
    this.shown = false;
  }

  update(dt: number) {
    const { input, services: S } = this.ctx, P = S.player;
    if (!(dt > 0) || !P) return;
    const p = P.position;
    if (P.mode !== 'foot' || P.dead || P.performing || P.boarding) { if (this.tried || this.shown) this.reset(p); return; }
    if (Math.hypot(p.x - this.at.x, p.z - this.at.z) > NEAR || Math.abs(p.y - this.at.y) > 1.5 || input.pressed('unstick')) { this.reset(p); return; }
    if (this.shown) return;
    if (this.wait > 0) { this.wait -= dt; return; }
    const f = input.axis('back', 'forward'), r = input.axis('left', 'right');
    if (!f && !r) return;
    const [fx, fz] = yawForward(P.cameraYaw), dx = fx * f - fz * r, dz = fz * f + fx * r;
    this.ways |= 1 << (((Math.round(Math.atan2(dz, dx) / (Math.PI / 2)) % 4) + 4) % 4);
    this.tried += dt;
    const n = (this.ways & 1) + ((this.ways >> 1) & 1) + ((this.ways >> 2) & 1) + ((this.ways >> 3) & 1);
    if (this.tried < PATIENCE || n < 3 || P.grounded === false || P.traversing) return;
    if (shutIn(this.ctx.physics, p, !!S.interiors?.inside || !!S.homes?.current)) this.shown = true;
    else { this.wait = AGAIN; this.tried = this.ways = 0; }
  }
}

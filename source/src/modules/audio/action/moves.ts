import { GROUP, RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { clamp, smoothstep } from '../dsp.ts';
import type { Engines } from '../engines.ts';
import type { Surface } from '../library.ts';
import type { Mixer } from '../mixer.ts';
import { groundOf, stuffOf, type Cue, type Stuff } from './model.ts';
import { prepare } from './reels.ts';
import type { On, Out, Part, Pending } from './stage.ts';
import { Bed } from './voicing.ts';

const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle;
const RIDE = ['cycle_tumble', 'cycle_lift', 'cycle_drag'];
const CLIMB = ['palm_plant', 'vault_over', 'mantle_haul', 'plank_knock'];

export function cycleFallCues(s: Surface, force: number, kind: string): Cue[] {
  const g = groundOf(s), k = clamp(force / 10, 0.5, 1.2), pitch = kind === 'moped' ? 0.75 : kind === 'kick' ? 1.15 : 1;
  return g === 'water' ? [] : [{ name: 'cycle_tumble', volume: k * (g === 'hard' ? 1 : 0.5), pitch, delay: 0.22 }, { name: 'body_rustle', volume: 1.3 }];
}

const KNOCK: Partial<Record<Stuff, string>> = { fence: 'rail_shake', pole: 'rail_shake', hollow: 'rail_shake', wood: 'plank_knock', tree: 'plank_knock' };
export function climbCues(kind: string, height: number, floor: Surface, stuff: Stuff): Cue[] {
  const knock: Cue[] = stuff === 'car' ? [{ name: 'bump_suspension', volume: 0.3, pitch: 1.3 }] : stuff === 'hedge' ? [{ name: 'stride_soft', volume: 2, pitch: 0.8 }]
    : KNOCK[stuff] ? [{ name: KNOCK[stuff], volume: 0.9, pitch: stuff === 'hollow' ? 0.7 : 1 }] : [];
  const push = { name: `step_${floor}`, volume: 1 };
  if (kind === 'mantle') {
    const d = clamp(0.25 + height * 0.3, 0.36, 0.95), p = clamp(0.75 / d, 0.85, 1.4);
    return [push, { name: 'palm_plant', volume: 0.9, delay: d * 0.12 }, { name: 'palm_plant', volume: 0.7, pitch: 0.92, delay: d * 0.12 + 0.05, force: true },
      ...knock.map((c) => ({ ...c, delay: d * 0.12 })), { name: 'mantle_haul', volume: 1, pitch: p }];
  }
  return [push, { name: 'palm_plant', volume: 1, delay: 0.1 }, ...knock.map((c) => ({ ...c, delay: 0.1 })), { name: 'vault_over', volume: 1 }, { name: 'stride_rattle', volume: 0.9, delay: 0.15 }];
}

function ledge(ctx: Ctx, h: number): Stuff {
  const ph = ctx.physics, { position: p, yaw } = ctx.services.player;
  const c = ph?.raycast?.({ x: p.x, y: p.y + clamp(h * 0.6, 0.2, 1.2), z: p.z }, { x: -Math.sin(yaw), y: 0, z: -Math.cos(yaw) }, 3.5, SOLID)?.collider;
  if (!c?.isValid()) return 'wall';
  const kind = ph.tagOf(c)?.kind, s = stuffOf(kind);
  if (s !== 'wall' || !kind || /build|landmark|wall/.test(kind)) return s;
  const t = c.shapeType(), S = RAPIER.ShapeType;
  if (t === S.Cylinder || t === S.Capsule) return c.radius() < 0.8 && c.halfHeight() > 0.6 ? 'pole' : 'wall';
  if (t === S.Cuboid) { const e = c.halfExtents(); return e && Math.max(e.x, e.z) < 0.5 && e.y > 0.9 ? 'pole' : 'wall'; }
  return 'wall';
}

export class Moves implements Part {
  private ctx: Ctx; private m: Mixer; private e: Engines; private drag: Bed;
  private car: Vehicle | null = null; private fell = false;

  constructor(ctx: Ctx, m: Mixer, e: Engines, out: Out, on: On) {
    this.ctx = ctx; this.m = m; this.e = e; this.drag = new Bed(m);
    prepare(m, CLIMB);
    on('vehicle:fall', ({ vehicle: v, up, force }) => {
      if (!v || v !== ctx.services.player.vehicle) return;
      const kind = ctx.services.vehicles?.ride?.kind ?? v.kind;
      if (up) return out.play([{ name: 'cycle_lift', volume: 0.9, pitch: kind === 'moped' ? 0.8 : 1 }]);
      const cues = cycleFallCues(out.ground(v), force || 6, kind);
      this.fell = cues.length > 0;
      out.play(cues);
    });
    on('player:traverse', (p) => { const h = p.height || 1; out.play(climbCues(p.kind ?? 'vault', h, out.floor(), ledge(ctx, h))); });
  }

  update(dt: number) {
    const me = this.ctx.services.player, v = me.vehicle ?? null, ride = v && me.mode === 'drive' ? this.ctx.services.vehicles?.ride : null;
    if (v !== this.car) { this.car = v; this.drag.stop(); if (ride) prepare(this.m, RIDE); }
    if (!v || !ride) return;
    const sp = Math.abs(v.speed), hard = ride.fallen && groundOf(this.e.tracks.get(v)?.surface ?? 'asphalt') === 'hard';
    this.drag.set('cycle_drag', hard ? smoothstep(1.5, 10, sp) : 0, 0.85 + clamp(sp / 15) * 0.35, dt);
  }

  settle(queue: Pending[]) {
    if (!this.fell) return;
    this.fell = false;
    for (let i = queue.length - 1; i >= 0; i--) if (!queue[i].o.at && queue[i].def.name === 'scrape' && queue[i].o.delay === 0.25) queue.splice(i, 1);
  }
}

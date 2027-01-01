import { GROUP, STEP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Body } from '../body.ts';
import { clamp, damp } from '../camrig/math.ts';
import type { Traversal } from '../moves/parkour.ts';
import { pace } from './haul.ts';

interface Source { readonly move: Traversal | null; readonly t: number }

const glides = new WeakMap<Ctx, Glide>();
const MOST = 0.5;
const soft = (v: number, most: number) => most * Math.tanh(v / most);

export function weigh(ctx: Ctx, source: Source, b: Body, m: Traversal) {
  const i = ctx.input, clips = ctx.services.player?.character?.crossings?.();
  pace(b, m, !i || !!(i.axis('back', 'forward') || i.axis('left', 'right')), !!clips?.madeFor(m.kind, m.kind === 'vault'));
  if (!glides.has(ctx)) glides.set(ctx, new Glide(ctx, source));
}

export function glideView(ctx: Ctx, goal: V3, feet: V3, dt: number, snap: boolean) { glides.get(ctx)?.apply(goal, feet, dt, snap); }

class Glide {
  private ctx: Ctx; private source: Source;
  private on = false;
  private x = 0; private y = 0; private z = 0;
  private dir = { x: 0, y: 0, z: 0 };
  constructor(ctx: Ctx, source: Source) { this.ctx = ctx; this.source = source; }

  apply(goal: V3, feet: V3, dt: number, snap: boolean) {
    const m = this.source.move;
    if (snap) { this.on = false; this.x = this.y = this.z = 0; return; }
    if (m?.flow) {
      this.on = true;
      const T = m.duration, L = m.length;
      const k = clamp((this.source.t - (1 - clamp(this.ctx.physics.alpha, 0, 1)) * STEP) / T, 0, 1), w = 1 - k;
      const a = clamp((m.flow.enter * T) / L, 0, 2.2), b = clamp((m.flow.leave * T) / L, 0, 2.2);
      const d = L * (k * w * w * a + k * k * (3 - 2 * k) - k * k * w * b);
      let o = soft(d - ((feet.x - m.from.x) * m.dx + (feet.z - m.from.z) * m.dz), MOST);
      if (Math.abs(o) > 0.02) {
        const s = Math.sign(o);
        this.dir.x = m.dx * s; this.dir.z = m.dz * s;
        const hit = this.ctx.physics.raycast(goal, this.dir, Math.abs(o) + 0.3, GROUP.ground | GROUP.static | GROUP.vehicle);
        if (hit) o = s * clamp(hit.dist - 0.3, 0, Math.abs(o));
      }
      this.x = m.dx * o; this.z = m.dz * o;
      let y = m.from.y + (m.to.y - m.from.y) * k * k * (3 - 2 * k);
      if (m.kind === 'vault') y += (feet.y - y) * 0.5;
      this.y = soft(y - feet.y, 0.6);
    } else {
      if (!this.on) return;
      const keep = 1 - damp(10, dt);
      this.x *= keep; this.y *= keep; this.z *= keep;
      if (Math.abs(this.x) + Math.abs(this.y) + Math.abs(this.z) < 2e-3) { this.on = false; this.x = this.y = this.z = 0; }
    }
    goal.x += this.x; goal.y += this.y; goal.z += this.z;
  }
}

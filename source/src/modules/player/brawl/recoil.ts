import type { BrawlMove } from '../../characters/melee/api.ts';
import { Rig } from '../../characters/rig.ts';
import { clamp, ease } from '../entry-recoil/body.ts';
import { behind, share, soften } from '../entry-recoil/heft.ts';
import { recoil, whiff } from '../entry-recoil/reactions.ts';
import { aboutOf } from '../entry-recoil/shown.ts';
import { drawnOf, type Drawn } from '../entry-recoil/takes.ts';
import type { Layer } from './layers.ts';

interface State { move: BrawlMove | null; d?: Drawn; held: number; spare?: Rig }
const states = new WeakMap<object, State>();

export const recoilLayer: Layer = (r, f) => {
  const m = f.move;
  let s = states.get(f.who);
  if (!s) states.set(f.who, (s = { move: null, held: 0 }));
  if (m !== s.move) { s.move = m; s.d = drawnOf(m); s.held = 0; }
  const d = s.d;
  if (!m || !d) return;
  if (d.hit) {
    if (f.t <= 1e-4) { s.held += f.dt; const most = clamp(d.hit.I * 0.7, 0.04, 0.09); d.early = most * (1 - Math.exp(-s.held / 0.08)); }
    const t = f.t + (d.early ?? 0) * (1 - ease(0, d.hit.D, f.t));
    if (d.back !== undefined) { const to = f.stance === 'block' ? 1 : 0; d.back = f.t < d.hit.D * 0.5 ? to : d.back + clamp(to - d.back, -f.dt * 6, f.dt * 6); }
    soften(r, f, d.hit);
    if (d.over) recoil(r, d.hit, t, d.over * share(behind(f), d.hit), !m.upper);
    return;
  }
  if (d.swing !== undefined && m.impact !== undefined && f.t > m.impact && aboutOf(d.of ?? m)?.went === 'whiff') {
    const t = f.t - m.impact, left = m.seconds - m.impact;
    if (d.miss) {
      const S = (s.spare ??= new Rig(r.rest.flatMap((p) => [p.x, p.y, p.z])));
      d.miss.pose(S, Math.min(1, (d.miss.impact + (t / left) * (d.miss.dur - d.miss.impact)) / d.miss.dur));
      r.blend(S, ease(0, 0.1, t) * 0.7 * (1 - ease(left * 0.6, left, t))).fk();
    } else whiff(r, f.hand, t, left, d.swing, (d.own ? 0.5 : 0.8) * (d.of ? 1.4 : 1));
  }
};

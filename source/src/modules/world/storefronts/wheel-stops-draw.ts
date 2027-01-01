import type { Station } from '../fuel/plan.ts';
import type { Kit } from '../infra/kit.ts';
import type { InfraPlan } from '../infra/plan.ts';
import { STOP, WHEEL_STOPS, wheelStops, type WheelStop } from './wheel-stops.ts';

function draw(k: Kit, w: WheelStop, y0: number, y1: number, far: boolean) {
  const [x, z] = w.at, d = STOP.depth / 2, h = STOP.height;
  const end = (s: number, y: number) => [x - w.fz * w.half * s, y, z + w.fx * w.half * s];
  const a = end(-1, y0), b = end(1, y1);
  if (far) { k.paint('tinted', w.color, 1, 0.3).strut([a[0], y0 + h / 2, a[2]], [b[0], y1 + h / 2, b[2]], STOP.depth, h); return; }
  k.paint('tinted', w.color, 1, 0.35).extrude([[-d, -0.08], [d, -0.08], [d, h * 0.45], [d * 0.6, h], [-d * 0.6, h], [-d, h * 0.45]], a, b, { caps: true });
  k.paint('matte', 0x2a2a2a, 1, 0.2);
  for (const s of [-0.6, 0.6]) {
    const c = end(s, (y0 + y1) / 2 + ((y1 - y0) * s) / 2 + h + 0.004), r = 0.025;
    const P = (u: number, v: number) => [c[0] + w.fx * u - w.fz * v, c[1], c[2] + w.fz * u + w.fx * v];
    k.faceTo(P(-r, -r), P(r, -r), P(r, r), P(-r, r), 0, 1, 0);
  }
}

export function layWheelStops(p: InfraPlan, s: Station) {
  if (WHEEL_STOPS[s.id] === undefined) return;
  for (const w of wheelStops(s)) {
    if (!w) continue;
    const g = (k: number) => p.ground(w.at[0] - w.fz * w.half * k, w.at[1] + w.fx * w.half * k);
    const y0 = g(-1), y1 = g(1);
    p.add(w.at[0], w.at[1], (o) => draw(o.mid, w, y0, y1, o.lod > 0), s.id);
  }
}

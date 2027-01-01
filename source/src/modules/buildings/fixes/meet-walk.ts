
import type { Road } from '../../../core/data.ts';
import { hardGrounds, quadsOutline } from '../../../core/hard-ground.ts';
import { SURF, at, pt2, type MeshBuf, type P3 } from '../mesh.ts';
import type { City, Door } from '../model.ts';

const FAR = 9, SERVED = 2.5, STEP = 0.25;
const LEAST = 3.5;
const LIFT = 0.025, SKIRT = 0.25, SLAB = 1.5, JOINT = 0.012;
const SLABS = [{ s: SURF.stucco, c: 0xb4b1aa }, { s: SURF.stucco, c: 0xaeaba4 }], SEAM = { s: SURF.plain, c: 0x6f6d68 };

interface Strip { s0: number; s1: number; len: number; cols: number; rows: number; ys: number[] }
const strips = new WeakMap<Door, Strip>();
const walk = (r: Road) => (r.kind === 'footway' || r.kind === 'path') && !r.bridge && !r.tunnel;

export function joinWalk(city: City, o: Door, was: number) {
  const e = o.wall.e;
  const on = (s: number, d: number, into = 0) => { const [x, z] = pt2(e, s, d); return city.geo.roadsNear(x, z, 6, walk).some((h) => h.dist <= (h.road.width || 1.8) / 2 - into); };
  let served = false;
  for (let d = 0.5; d <= SERVED && !served; d += STEP) served = on(was, d);
  if (!served || on(o.s, 1)) return;
  let len = LEAST;
  for (let d = 1; d <= FAR; d += 0.1) if (on(o.s, d)) { len = Math.max(LEAST, d + 0.2); break; }
  len = Math.min(len, city.clearAhead(e, o.s));
  if (len < 1) return;
  const h = o.w / 2 + 0.15, dir = Math.sign(was - o.s);
  let edge = o.s + dir * h;
  for (let s = o.s; (was - s) * dir > 0; s += dir * 0.1) if (on(s, 1.5)) { edge = dir > 0 ? Math.max(edge, s + 0.15) : Math.min(edge, s - 0.15); break; }
  const s0 = dir < 0 ? edge : o.s - h, s1 = dir > 0 ? edge : o.s + h;
  const cols = Math.max(1, Math.round((s1 - s0) / SLAB)), rows = Math.max(1, Math.round(len / SLAB)), ys: number[] = [];
  for (let i = 0; i <= rows; i++) for (let k = 0; k <= cols; k++) ys.push(city.groundY(...pt2(e, s0 + ((s1 - s0) * k) / cols, (len * i) / rows)) + LIFT);
  strips.set(o, { s0, s1, len, cols, rows, ys });
  hardGrounds.add(quadsOutline([...pt2(e, s0, 0), ...pt2(e, s1, 0), ...pt2(e, s1, len), ...pt2(e, s0, len)]), true);
}

export function layWalk(m: Pick<MeshBuf, 'paint' | 'faceTo'>, o: Door) {
  const q = strips.get(o);
  if (!q) return;
  const e = o.wall.e, { s0, s1, len, cols, rows, ys } = q, w = (s1 - s0) / cols, l = len / rows;
  const y = (i: number, k: number) => ys[i * (cols + 1) + k];
  for (let i = 0; i < rows; i++) for (let k = 0; k < cols; k++) {
    const p = (u: number, v: number, down = 0): P3 => {
      const a = y(i, k) + (y(i, k + 1) - y(i, k)) * u, b = y(i + 1, k) + (y(i + 1, k + 1) - y(i + 1, k)) * u;
      return at(e, s0 + (k + u) * w, a + (b - a) * v - down, (i + v) * l);
    };
    const ju = JOINT / w, jv = JOINT / l;
    m.paint(SLABS[(i + k) % 2]);
    m.faceTo([p(ju, jv), p(1 - ju, jv), p(1 - ju, 1 - jv), p(ju, 1 - jv)], 0, 1, 0);
    m.paint(SEAM);
    m.faceTo([p(0, 0, 0.008), p(1, 0, 0.008), p(1, 1, 0.008), p(0, 1, 0.008)], 0, 1, 0);
    m.paint(SLABS[1]);
    if (k === 0) m.faceTo([p(0, 0), p(0, 1), p(0, 1, SKIRT), p(0, 0, SKIRT)], -e.tx, 0, -e.tz);
    if (k === cols - 1) m.faceTo([p(1, 0), p(1, 1), p(1, 1, SKIRT), p(1, 0, SKIRT)], e.tx, 0, e.tz);
    if (i === rows - 1) m.faceTo([p(0, 1), p(1, 1), p(1, 1, SKIRT), p(0, 1, SKIRT)], e.nx, 0, e.nz);
  }
}

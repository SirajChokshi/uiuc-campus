import { inPoly, rd, rw } from '../geom.ts';
import type { Finish, Stage } from '../looks/stage.ts';
import type { PRoom } from '../plan.ts';
import type { RoomType } from './surfaces-catalogue.ts';

const SOFFIT = new Set<RoomType>(['lounge', 'lobby', 'waiting', 'meeting', 'event_hall', 'library', 'restaurant', 'cafe', 'dining', 'hotel_room', 'open_office', 'living']);
const VENTS = new Set<RoomType>(['office', 'open_office', 'meeting', 'classroom', 'clinic', 'waiting', 'lobby', 'corridor', 'lab', 'library', 'lounge', 'break_room', 'restroom', 'dorm', 'hotel_room']);

export function detailCeiling(st: Stage, r: PRoom, type: RoomType, fin: Finish): boolean {
  if (st.low || !st.fixtures || r.src.space?.ceilingShape || (fin.ceil !== 'plain' && fin.ceil !== 'tile') || (fin.roof && !/wall_paint|tile|acoustic/.test(fin.roof))) return false;
  let hung = false;
  const { M } = st, H = r.h, b = r.inner, W = rw(b), D = rd(b);
  const lights = st.fixtures.filter((q) => q.room === r.i);
  M.place();
  const clear = (x: number, z: number, d: number) => lights.every((q) => Math.hypot(q.x - x, q.z - z) > d);
  const square = Math.abs(W * D - r.area) < r.area * 0.03;
  if (fin.ceil === 'plain' && SOFFIT.has(type) && square && H >= 2.9 && Math.min(W, D) >= 4.5 && r.area >= 28 && r.area < 500) {
    const w = 0.7, drop = 0.22, y = H - drop;
    const near = lights.some((q) => Math.min(q.x - b.x0, b.x1 - q.x, q.z - b.z0, b.z1 - q.z) < w + 0.5);
    const tall = r.walls.some((wall) => wall.cuts.some((k) => k.y1 > y - 0.1));
    if (!near && !tall) {
      hung = true;
      const c = fin.rc === 0xffffff ? 0xe4e0d8 : fin.rc, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
      M.box('wall_paint', c, cx, y, b.z0 + w / 2, W, drop, w, 't');
      M.box('wall_paint', c, cx, y, b.z1 - w / 2, W, drop, w, 't');
      M.box('wall_paint', c, b.x0 + w / 2, y, cz, w, drop, D - 2 * w, 't');
      M.box('wall_paint', c, b.x1 - w / 2, y, cz, w, drop, D - 2 * w, 't');
    }
  }
  if (!VENTS.has(type) || r.area < 8 || H > 5) return hung;
  const n = Math.min(6, Math.max(1, Math.round(r.area / 40)));
  let put = 0;
  for (let i = 0; i < 12 && put < n; i++) {
    const u = ((i * 0.618 + 0.27) % 1) * 0.7 + 0.15, v = ((i * 0.382 + 0.31) % 1) * 0.7 + 0.15;
    const x = b.x0 + u * W, z = b.z0 + v * D;
    if (Math.min(u, 1 - u) * W < 1.1 || Math.min(v, 1 - v) * D < 1.1 || !inPoly(r.poly, x, z) || !clear(x, z, 1.1)) continue;
    const s = fin.ceil === 'tile' ? 0.28 : 0.22;
    for (const [k, c, dy] of [[1, 0xd8d6d0, 0.006], [0.8, 0x6a6a68, 0.009], [0.62, 0xd8d6d0, 0.012], [0.42, 0x6a6a68, 0.015], [0.26, 0xd8d6d0, 0.018]]) {
      const h = s * k;
      M.quad('paint', c, [x - h, H - dy, z - h], [2 * h, 0, 0], [0, 0, 2 * h]);
    }
    put++;
  }
  return hung;
}


import { EVERYTHING, PROPS, heldIn, roomsIn } from '../core/intrusion.ts';
import { blocks, intrudes, type Free } from '../core/vacancy.ts';
import type { RAPIER } from '../core/physics.ts';
import type { Solid } from './collide-format.ts';

const STAYS = new Set(['manhole', 'utility_pole']);

export function yields(layer: string, s: Solid, c: RAPIER.Collider, v: Free): boolean {
  const b = s.box, k = s.cyl;
  if (!b && !k) return false;
  const o = (b ?? k)!, x = o[0], z = o[2];
  const w = b ? b[3] * 2 : k![3] * 2, h = b ? b[4] * 2 : k![4] * 2, d = b ? b[5] * 2 : w, y = o[1] - h / 2;
  const yaw = b ? 2 * Math.atan2(b[7], b[9]) : 0, R = roomsIn(v), H = heldIn(v);
  const q = v.box, r = Math.max(w, d, 20);
  if (x + r < q[0] || x - r > q[3] || z + r < q[2] || z - r > q[5]) return false;
  switch (layer) {
    case 'dressing': return blocks(v, c);
    case 'streetlife': return !!H?.holds(x, y + 0.3, z, h - 0.3) || !!R?.intrudes(PROPS, x, y + 0.3, z, w, Math.max(0.5, h - 0.3), d, yaw);
    case 'nature': {
      if (s.kind === 'tree' && s.id !== undefined) return !!H?.holds(x, y + 1, z, h);
      if (k) return !!H && (s.kind === 'urn' ? H.holds(x, y, z, h) : intrudes(H, x, y + 0.3, z, w, h - 0.3, d));
      const wide = w / 0.85;
      return (!!H && intrudes(H, x, y, z, wide, Math.max(0.3, h), d, yaw)) || !!R?.intrudes(EVERYTHING, x, y, z, wide, Math.max(0.3, h), d, yaw);
    }
    case 'world': {
      if (!s.gives || STAYS.has(s.kind)) return false;
      if (s.gives === 3) {
        const pad = R && !H ? 0 : 1, long = Math.max(w, d), n = Math.min(40, Math.max(2, Math.ceil(long / 0.5)));
        const ax = w > d ? Math.cos(yaw) : Math.sin(yaw), az = w > d ? -Math.sin(yaw) : Math.cos(yaw);
        let inside = 0;
        for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n - 0.5) * long; if (v.holds(x + ax * t, y - pad, z + az * t, Math.max(1, h) + 2 * pad)) inside++; }
        return inside * 2 >= n && (1 - inside / n) * long <= 5;
      }
      const [ix, iy, iz, iw, ih, id, many] = s.item!, most = Math.max(iw, ih, id);
      if (s.gives === 1) return (most <= 8 && v.holds(ix, iy, iz, Math.max(1, most))) || (!!many && !!R && R.holds(x, y, z, 1));
      if (H) {
        const e = H.at(ix, iy, iz, Math.max(1, ih), 0.3);
        if (e?.open && ih <= Math.max(8, e.box[4] - e.box[1]) && Math.max(iw, id) <= Math.max(8, Math.hypot(e.box[3] - e.box[0], e.box[5] - e.box[2]) + 1)) return true;
      }
      return !!R && most <= 4 && Math.min(iw, id) >= 0.5 && R.deep(ix, iy, iz, Math.max(1, ih), 0.75);
    }
    default: return false;
  }
}

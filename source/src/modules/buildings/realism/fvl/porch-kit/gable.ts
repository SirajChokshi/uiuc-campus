import { SURF, type Surf } from '../../../mesh.ts';
import { FIN } from '../../roofwork-kit.ts';
import type { Finish } from './finish.ts';
import type { Cornice } from './look.ts';
import type { Lathe } from './mesh.ts';
import { coat, stone } from './parts.ts';

export interface Gable { a: number; b: number; y: number; d: number; h: number; roof: Surf }

export function gable(L: Lathe, G: Gable, kind: Cornice, wood: Finish, wall: Surf, fine: boolean) {
  const { a, b, y, d, h, roof } = G, mid = (a + b) / 2, half = (b - a) / 2, shade = L.shade;
  L.frame(0, 0);
  L.shade = null;
  const k = h / half, len = Math.hypot(1, k), T = Math.min(0.16, h * 0.3), over = 0.06;
  const front = d + 0.16, face = d - 0.02, peak = y + h;
  const clad = wall.s === SURF.siding || wall.s === SURF.shingle_wood || wall.s === SURF.stucco || wall.s === SURF.wood;

  for (const dir of [-1, 1]) {
    const eave = mid + dir * (half + over), ey = y - over * k, ns = (dir * k) / len, ny = 1 / len;
    const heel = mid + dir * (half + over - (T - over * k) / k);
    stone(L, roof);
    L.m.style = roof.s === SURF.shingle || roof.s === SURF.slate ? FIN.slope : 0;
    L.quad([eave, ey, 0, eave, ey, front, mid, peak, front, mid, peak, 0], ns, ny, 0);
    coat(L, wood);
    L.quad([heel, y, 0, heel, y, front, mid, peak - T, front, mid, peak - T, 0], -ns, -ny, 0, 0.7, 0.7);
    L.quad([heel, y, front, mid, peak - T, front, mid, peak, front, eave, y, front], 0, 0, 1, 0.95, 1);
    L.quad([heel, y, 0, eave, y, 0, eave, y, front, heel, y, front], 0, -1, 0, 0.7, 0.7);
    if (fine && kind === 'crown') {
      const t2 = T * 0.4, f2 = front + 0.03, h2 = mid + dir * (half - t2 / k);
      L.quad([h2, y, f2, mid, peak - t2, f2, mid, peak, f2, eave, y, f2], 0, 0, 1, 1, 1);
      L.quad([h2, y, front, mid, peak - t2, front, mid, peak - t2, f2, h2, y, f2], -ns, -ny, 0, 0.7, 0.8);
    }
  }
  const inset = T / k, s0 = a + inset, s1 = b - inset, top = peak - T;
  if (clad && kind !== 'crown') stone(L, wall); else coat(L, wood);
  const ao = clad && kind !== 'crown' ? 0.85 : 0.7;
  L.tri(L.v(s0, y, face, 0, 0, 1, ao), L.v(s1, y, face, 0, 0, 1, ao), L.v(mid, top, face, 0, 0, 1, ao * 0.7));
  coat(L, wood);
  const room = top - y;
  if (room > 0.35) {
    if (kind === 'eave') {
      const w = 0.045, f = face + 0.06;
      L.box(mid - w, mid + w, y, top - 0.02, face, f, 3, 1, 0.8);
      for (const dir of [-1, 1]) {
        const u = Math.min(half * 0.45, room / k * 0.8), v = top - u * k;
        L.frame(mid, face + 0.03);
        L.band([[dir * 0.02, y + 0.02, 0.9], [dir * (u + 0.05), v + 0.02, 0.8]], [[dir * 0.02, y + 0.12, 0.9], [dir * (u - 0.04), v + 0.06, 0.8]], 0.05, 1);
      }
      L.frame(0, 0);
    } else {
      const w = Math.min(0.22, room * 0.32), v0 = y + room * 0.16, v1 = v0 + w * 1.3;
      L.box(mid - w - 0.05, mid + w + 0.05, v0 - 0.05, v1 + 0.05, face, face + 0.03, 0, 1, 1);
      stone(L, { c: 0x4a4744, s: SURF.louver }).quad([mid - w, v0, face + 0.035, mid + w, v0, face + 0.035, mid + w, v1, face + 0.035, mid - w, v1, face + 0.035], 0, 0, 1, 0.8, 0.6);
    }
  }
  L.shade = shade;
}

export function hip(L: Lathe, a: number, b: number, d: number, e: number, y: number, rise: number, roof: Surf) {
  const shade = L.shade, inset = Math.min(1.2, (b - a) / 3), top = y + rise, D = d + e;
  L.frame(0, 0);
  L.shade = null;
  stone(L, roof);
  L.m.style = roof.s === SURF.shingle || roof.s === SURF.slate ? FIN.slope : 0;
  const l = Math.hypot(rise, D), w = inset + e, k = Math.hypot(rise, w);
  L.quad([a - e, y, D, b + e, y, D, b - inset, top, 0, a + inset, top, 0], 0, D / l, rise / l);
  for (const [s, t, dir] of [[a - e, a + inset, -1], [b + e, b - inset, 1]]) L.tri(L.v(s, y, D, (dir * rise) / k, w / k, 0), L.v(t, top, 0, (dir * rise) / k, w / k, 0), L.v(s, y, 0, (dir * rise) / k, w / k, 0));
  L.m.style = 0;
  L.shade = shade;
}

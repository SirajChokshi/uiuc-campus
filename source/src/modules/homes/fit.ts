import type { Polygon, XZ } from '../../core/data.ts';
import { inPolygon, ringArea } from '../../core/geo.ts';

export interface Frame2 { x: number; z: number; yaw: number; w: number; d: number }

export function toWorld2(f: Frame2, u: number, v: number): XZ {
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
  return [f.x + u * c + v * s, f.z - u * s + v * c];
}
export function toLocal2(f: Frame2, x: number, z: number): XZ {
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw), dx = x - f.x, dz = z - f.z;
  return [dx * c - dz * s, dx * s + dz * c];
}
export const inside = (f: Frame2, x: number, z: number, pad = 0) => {
  const [u, v] = toLocal2(f, x, z);
  return u >= -pad && v >= -pad && u <= f.w + pad && v <= f.d + pad;
};

export function centered(cx: number, cz: number, yaw: number, w: number, d: number): Frame2 {
  const f = { x: cx, z: cz, yaw, w, d };
  const [x, z] = toWorld2(f, -w / 2, -d / 2);
  return { x, z, yaw, w, d };
}

export function dominantYaw(ring: XZ[]) {
  let best = 0, yaw = 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
    const len = Math.hypot(bx - ax, bz - az);
    if (len > best) { best = len; yaw = Math.atan2(-(bz - az), bx - ax); }
  }
  return yaw;
}

export function fits(f: Frame2, poly: Polygon, margin = 0.25) {
  const nu = Math.max(2, Math.ceil(f.w / 1.5)), nv = Math.max(2, Math.ceil(f.d / 1.5));
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const [x, z] = toWorld2(f, -margin + ((f.w + 2 * margin) * i) / nu, -margin + ((f.d + 2 * margin) * j) / nv);
    if (!inPolygon(poly, x, z)) return false;
  }
  return !poly.some((ring) => ring.some(([x, z]) => inside(f, x, z, margin * 0.5)));
}

export function polyArea(p: Polygon) { return Math.abs(ringArea(p[0])) - p.slice(1).reduce((a, r) => a + Math.abs(ringArea(r)), 0); }

export function obb(poly: Polygon, yaw = dominantYaw(poly[0])): Frame2 {
  const o = { x: 0, z: 0, yaw, w: 0, d: 0 };
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  for (const [x, z] of poly[0]) {
    const [u, v] = toLocal2(o, x, z);
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const [x, z] = toWorld2(o, u0, v0);
  return { x, z, yaw, w: u1 - u0, d: v1 - v0 };
}

export function faceDoor(f: Frame2, toward: XZ, keepAspect = true): Frame2 {
  const [cx, cz] = toWorld2(f, f.w / 2, f.d / 2);
  let best = f, bd = Infinity;
  for (let k = 0; k < 4; k++) {
    if (keepAspect && k % 2) continue;
    const g = centered(cx, cz, f.yaw + (k * Math.PI) / 2, k % 2 ? f.d : f.w, k % 2 ? f.w : f.d);
    const [x, z] = toWorld2(g, g.w / 2, g.d), dist = Math.hypot(x - toward[0], z - toward[1]);
    if (dist < bd) { bd = dist; best = g; }
  }
  return best;
}

export interface FitOpts {
  poly: Polygon;
  near: XZ;
  sizes: [number, number][];
  doorToward: XZ;
  cost?: (f: Frame2) => number;
  margin?: number;
}

export function findFit(o: FitOpts): Frame2 | null {
  const box = obb(o.poly);
  const [nu, nv] = toLocal2(box, o.near[0], o.near[1]);
  for (const [w, d] of o.sizes) {
    let best: Frame2 | null = null, bc = Infinity;
    for (const turn of [0, 1]) {
      const ew = turn ? d : w, ed = turn ? w : d;
      if (ew > box.w || ed > box.d) continue;
      const step = Math.max(0.5, Math.max(box.w, box.d) / 40);
      const cands: { u: number; v: number; dist: number }[] = [];
      const cu = Math.min(Math.max(nu, ew / 2), box.w - ew / 2), cv = Math.min(Math.max(nv, ed / 2), box.d - ed / 2);
      cands.push({ u: cu, v: cv, dist: 0 });
      for (let u = ew / 2 + 0.3; u <= box.w - ew / 2 - 0.29; u += step)
        for (let v = ed / 2 + 0.3; v <= box.d - ed / 2 - 0.29; v += step) cands.push({ u, v, dist: Math.hypot(u - nu, v - nv) });
      cands.sort((a, b) => a.dist - b.dist);
      let tried = 0;
      for (const c of cands) {
        if (c.dist >= bc || tried > 400) break;
        const [x, z] = toWorld2(box, c.u, c.v);
        const f = centered(x, z, box.yaw + (turn * Math.PI) / 2, w, d);
        if (!fits(f, o.poly, o.margin)) continue;
        tried++;
        const edge = Math.min(c.u - ew / 2, box.w - c.u - ew / 2, c.v - ed / 2, box.d - c.v - ed / 2);
        const cost = c.dist + edge * 0.5 + (o.cost?.(f) ?? 0);
        if (cost < bc) { bc = cost; best = f; }
      }
    }
    if (best) return faceDoor(best, o.doorToward);
  }
  return null;
}

import { soup } from '../../vehicles/cabinfit/rays.ts';
import type { Part } from '../../vehicles/model.ts';

type P = [number, number, number];
type XZ = { x: number; z: number };

export const AIM = 0.62;
const UP = [0.55, 0.72, 0.9];
const CELL = 0.05, NX = 52, NY = 26, NZ = 68;

const SPOTS: P[] = [];
for (const f of [2, 1.6, 2.4, 1.3]) for (const a of [0.3, 0.1, 0.5, -0.1, 0.65]) for (const u of [1.25, 1.05]) SPOTS.push([a, u, f]);

class Cells {
  g = new Uint8Array(NX * NY * NZ);
  y0: number; z0: number;
  constructor(parts: Part[], y: number, z: number) {
    const y0 = (this.y0 = y + 0.35), z0 = (this.z0 = z - 2.9), x0 = -1.3;
    const S = soup(parts.filter((q) => !q.glass), { at: [0, 0, 0], yaw: 0 }, [x0, y0, z0], [-x0, y0 + NY * CELL, z0 + NZ * CELL]), p = S.p;
    for (let t = 0, o = 0; t < S.n; t++, o += 9) {
      const ax = (p[o] - x0) / CELL, ay = (p[o + 1] - y0) / CELL, az = (p[o + 2] - z0) / CELL;
      const ux = (p[o + 3] - x0) / CELL - ax, uy = (p[o + 4] - y0) / CELL - ay, uz = (p[o + 5] - z0) / CELL - az;
      const vx = (p[o + 6] - x0) / CELL - ax, vy = (p[o + 7] - y0) / CELL - ay, vz = (p[o + 8] - z0) / CELL - az;
      const nu = Math.min(200, Math.max(1, Math.ceil(Math.max(Math.abs(ux), Math.abs(uy), Math.abs(uz)) * 1.5)));
      const nv = Math.min(200, Math.max(1, Math.ceil(Math.max(Math.abs(vx), Math.abs(vy), Math.abs(vz)) * 1.5)));
      for (let i = 0; i <= nu; i++) {
        const s = i / nu, m = Math.ceil(nv * (1 - s));
        for (let j = 0; j <= m; j++) {
          const r = m ? ((1 - s) * j) / m : 0, a = Math.floor(ax + ux * s + vx * r), b = Math.floor(ay + uy * s + vy * r), c = Math.floor(az + uz * s + vz * r);
          if (a >= 0 && a < NX && b >= 0 && b < NY && c >= 0 && c < NZ) this.g[(c * NY + b) * NX + a] = 1;
        }
      }
    }
  }
  full(x: number, y: number, z: number) {
    const a = Math.floor((x + 1.3) / CELL), b = Math.floor((y - this.y0) / CELL), c = Math.floor((z - this.z0) / CELL);
    return a >= 0 && a < NX && b >= 0 && b < NY && c >= 0 && c < NZ && this.g[(c * NY + b) * NX + a] === 1;
  }
  blocked(a: P, x: number, y: number, z: number, stop = 0.3) {
    const dx = x - a[0], dy = y - a[1], dz = z - a[2], d = Math.sqrt(dx * dx + dy * dy + dz * dz), n = Math.ceil((d - stop) / 0.045);
    for (let i = 1; i <= n; i++) { const t = (i * 0.045) / d; if (this.full(a[0] + dx * t, a[1] + dy * t, a[2] + dz * t)) return true; }
    return false;
  }
  tight([x, y, z]: P) {
    for (let i = -5; i <= 5; i++) for (let j = -4; j <= 4; j += 2) for (let k = -5; k <= 5; k++) if (this.full(x + i * CELL, y + j * CELL, z + k * CELL)) return true;
    return false;
  }
}

function between(o: XZ, at: P, to: P) {
  const dx = to[0] - at[0], dz = to[2] - at[2];
  const t = Math.max(0, Math.min(1, ((o.x - at[0]) * dx + (o.z - at[2]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(at[0] + dx * t - o.x, at[2] + dz * t - o.z) < 0.5;
}

const found = new Map<string, { at: P; cost: number }[]>();

export function vantage(key: string, parts: Part[] | undefined, x: number, y: number, z: number, others: readonly XZ[] = []): P {
  const id = `${key}|${x.toFixed(2)}|${z.toFixed(2)}`, to: P = [x, y + AIM, z];
  let list = found.get(id);
  if (!list) {
    const side = Math.sign(x) || 1, C = new Cells(parts ?? [], y, z);
    list = [];
    SPOTS.forEach(([a, u, f], i) => {
      const at: P = [-side * a, y + u, z - f];
      if (C.tight(at)) return;
      const dx = x - at[0], dz = z - at[2], h = Math.hypot(dx, dz), rx = -dz / h, rz = dx / h;
      let cost = i * 0.08;
      for (let k = -4; k <= 4; k++) for (const up of UP) {
        if (C.blocked(at, x + rx * k * 0.1, y + up, z + rz * k * 0.1)) cost += Math.abs(k) <= 2 ? 3 : 1;
      }
      list!.push({ at, cost });
    });
    if (!list.length) list.push({ at: [-side * 0.3, y + 1.2, z - 2], cost: 0 });
    found.set(id, list);
  }
  let best = list[0].at, low = Infinity;
  for (const c of list) {
    const cost = c.cost + (others.some((o) => between(o, c.at, to)) ? 20 : 0);
    if (cost < low) { low = cost; best = c.at; }
  }
  return best;
}

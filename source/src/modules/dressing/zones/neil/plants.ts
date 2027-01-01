import { leaf, lib, shade, solid, type Kit, type Surf, type V3 } from '../../kit.ts';

export const MULCH = lib('mulch', 0x5a3f2c);
export const RED_MULCH = lib('mulch', 0x70392a);

export type Plant = 'yew' | 'box' | 'reed' | 'fountain' | 'blue' | 'floss' | 'cone' | 'spirea' | 'hedge' | 'tree';

interface Kind { id?: string; w: number; h: number; color: number; bloom?: number; grass?: boolean; wide?: number }

const KINDS: Record<Plant, Kind> = {
  yew: { id: 'veg_shrub_boxwood', w: 1.1, h: 0.85, wide: 1.25, color: 0x3c5229 },
  box: { id: 'veg_shrub_boxwood', w: 1.1, h: 0.85, color: 0x4d612f },
  hedge: { id: 'veg_shrub_boxwood', w: 1.1, h: 0.85, color: 0x3c5229 },
  reed: { id: 'veg_prairie_grass_big_bluestem', w: 1.3, h: 1.9, color: 0x5d7a38, grass: true, wide: 1.2 },
  fountain: { id: 'veg_ornamental_grass_fountain', w: 1.25, h: 0.9, color: 0x4f7a32, grass: true },
  blue: { id: 'veg_ornamental_grass_fountain', w: 1.25, h: 0.9, color: 0x5a7d3c, grass: true, wide: 0.95 },
  floss: { id: 'veg_flower_ageratum', w: 0.85, h: 0.45, wide: 1.25, color: 0x46662e, bloom: 0x7d78d8 },
  cone: { id: 'veg_flower_coneflower', w: 1.1, h: 0.8, wide: 1.1, color: 0x46662e, bloom: 0xc068a8 },
  spirea: { w: 1.35, h: 1.0, color: 0x4d6e2e },
  tree: { id: 'veg_tree_crabapple_small', w: 5.2, h: 5, color: 0x4a6a2c },
};

export type Trim = Partial<Record<Plant, Plant>>;
export const density: { models: boolean; trim: Trim | null } = { models: true, trim: null };

const norm = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

const far = (p: Plant): Plant => (p === 'cone' ? 'floss' : p === 'floss' || p === 'tree' ? p : density.trim?.reed ? 'box' : 'reed');

export function plant(k: Kit, kind: Plant, x: number, y: number, z: number, h = KINDS[kind].h, turn?: number, sx = 1, sz = 1) {
  kind = density.trim?.[kind] ?? kind;
  const f = k.near ? kind : far(kind), p = KINDS[f], wide = (p.wide ?? 1) * (f === 'reed' && kind !== 'reed' ? 1.8 : 1);
  const s = h / p.h, yaw = turn ?? k.rng() * Math.PI * 2, wx = wide * sx, wz = wide * sz;
  if (!p.id) return bush(k, x, y, z, ((p.w * s) / 2) * sx, h * 0.55, ((p.w * s) / 2) * sz, p.color);
  if (density.models && k.model(p.id, x, y - 0.04, z, yaw, s)) {
    if (wx !== 1 || wz !== 1) { const m = k.models[k.models.length - 1].m; for (let i = 0; i < 3; i++) { m[i] *= wx; m[8 + i] *= wz; } }
    return;
  }
  const r = (p.w * s) / 2;
  if (kind === 'tree') k.cyl(solid(0x4a3a2e), x, y, z, h * 0.035, h * 0.55, { seg: 6 });
  if (!k.near) {
    if (p.bloom) k.face(leaf(p.bloom), [[x - r * 0.8, y + h * 0.7, z], [x, y + h * 0.8, z - r * 0.8], [x + r * 0.8, y + h * 0.7, z], [x, y + h * 0.8, z + r * 0.8]], { toward: [0, 1, 0] });
    else if (p.grass) for (const [a, b] of [[r * 0.7, 0], [0, r * 0.7]]) k.face(leaf(p.color), [[x - a * 0.4, y, z - b * 0.4], [x + a * 0.4, y, z + b * 0.4], [x + a, y + h, z + b], [x - a, y + h, z - b]], { soft: [[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]] });
    else bush(k, x, y, z, r * wx * (kind === 'tree' ? 0.8 : 1), kind === 'tree' ? h * 0.6 : h * 0.55, r * wz * (kind === 'tree' ? 0.8 : 1), p.color, kind === 'tree' ? h * 0.35 : 0);
    return;
  }
  if (kind === 'tree') return bush(k, x, y, z, r * 0.8, h * 0.3, r * 0.8, p.color, h * 0.4);
  if (p.grass) { if (k.vary() < 0.6) k.tuft(x, y, z, h, r * 0.9, p.color); return; }
  k.shrub(x, y + h * 0.45, z, r * 0.9, h * 0.5, r * 0.9, { color: p.color, bloom: p.bloom, leafSize: 0.2 });
}

function bush(k: Kit, x: number, y: number, z: number, rx: number, ry: number, rz: number, color: number, lift = 0) {
  const base = leaf(color), R = k.vary, cy = y + ry * 0.85 + lift, n = k.pick(8, 5), m = k.pick(4, 2), c = k.pick(0.8, 1), g: V3[][] = [], ns: V3[][] = [];
  for (let j = 0; j <= m; j++) {
    const e = -0.3 + (j / m) * 1.87;
    g.push([]); ns.push([]);
    for (let i = 0; i <= n; i++) {
      const a = (-(i % n) / n) * 6.2832, d: V3 = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
      g[j].push([x + d[0] * rx * c, cy + d[1] * ry * c, z + d[2] * rz * c]); ns[j].push(d);
    }
  }
  k.grid(shade(base, k.pick(0.4, 0.9)), g, { normals: ns });
  if (!k.near) return;
  const count = Math.min(230, Math.round(90 + (rx * ry + ry * rz + rx * rz) * 520)), ph = R() * 6;
  for (let i = 0; i < count; i++) {
    const a = R() * 6.283, e = -0.25 + R() * 1.8, d: V3 = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
    const f = 0.84 + 0.1 * Math.sin(a * 4 + ph + e * 2) + R() * 0.14, L = 0.05 + R() * 0.04;
    const q: V3 = [x + d[0] * rx * f, cy + d[1] * ry * f, z + d[2] * rz * f], t = norm([d[0] * 0.6 + R() - 0.5, d[1] * 0.5 + R() - 0.7, d[2] * 0.6 + R() - 0.5]), w = norm([-t[2], R() - 0.4, t[0]]);
    const P = (u: number, v: number): V3 => [q[0] + t[0] * u + w[0] * v, q[1] + t[1] * u + w[1] * v, q[2] + t[2] * u + w[2] * v];
    const ao = 0.55 + f * 0.25 + e * 0.25, tone = shade(lift === 0 && e > 0.2 && R() < 0.1 ? leaf(0xd58bb0) : base, 0.7 + R() * 0.7);
    k.face(tone, [P(-L, 0), P(0, L * 0.65), P(L, 0), P(0, -L * 0.65)], { soft: [d, d, d, d], ao: [ao * 0.8, ao, ao * 1.2, ao] });
  }
}

export function boulder(k: Kit, surf: Surf, x: number, y: number, z: number, r: number, flat = 0.6) {
  const R = k.rng, ph = [R() * 6, R() * 6, R() * 6], yaw = R() * 6.28, n = k.pick(12, 6), m = k.pick(6, 3), g: V3[][] = [];
  for (let j = 0; j <= m; j++) {
    const e = -0.2 + (j / m) * (Math.PI / 2 + 0.2), row: V3[] = [];
    for (let i = 0; i <= n; i++) {
      const a = ((i % n) / n) * Math.PI * 2;
      const q = 1 + 0.16 * Math.sin(a * 2 + ph[0]) + 0.1 * Math.sin(a * 3 + ph[1] + e * 2) + 0.04 * Math.sin(a * 5 + ph[2] + e * 4);
      const c = Math.cos(e) * q * 1.05;
      row.push([Math.cos(a) * c * r * 1.25, (Math.sin(e) * (1 + 0.1 * Math.sin(a * 2 + ph[2])) + 0.1) * r * flat * 1.3, Math.sin(a) * c * r * 0.9]);
    }
    g.push(row);
  }
  k.at(x, y, z, yaw, () => k.grid(shade(surf, 0.9 + R() * 0.15), g, { flip: true, ao: g.map((row, j) => row.map(() => 0.65 + (0.4 * j) / m)) }));
}

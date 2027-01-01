import { yawFromDir } from '../../core/geo.ts';
import type { Layout, Plant, PlantKind } from './layout.ts';
import { along, hash2, hashStr, noise2 } from './site.ts';
import { EARLY, SPECIES } from './species.ts';

export const TONE = { scatter: 0, ginkgo: 1, pile: 2, drift: 0, heap: 1, plowed: 2 };

export interface Dressing {
  kinds: Set<PlantKind>;
  crops: [number, number, number][];
  leafFall: number;
  heroes?: Set<string>;
}

export type Put = (kind: PlantKind, x: number, z: number, yaw: number, sx: number, sy: number, sz: number, seed: number, tone?: number) => Plant;

export function* dress(L: Layout, D: Dressing, x0: number, z0: number, size: number, put: Put): Generator<void, void> {
  const site = L.site, x1 = x0 + size, z1 = z0 + size, has = (k: PlantKind) => D.kinds.has(k);
  const grid = function* (w: number, d: number, salt: number, fn: (x: number, z: number, r: number, s: number) => void, b = { minX: x0, minZ: z0, maxX: x1, maxZ: z1 }): Generator<void, void> {
    const ex = Math.min(b.maxX, x1), ez = Math.min(b.maxZ, z1);
    let n = 0;
    for (let u = Math.ceil(Math.max(b.minX, x0) / w); u * w < ex; u++) {
      for (let v = Math.ceil(Math.max(b.minZ, z0) / d); v * d < ez; v++) fn(u * w, v * d, hash2(u, v, salt), hash2(u, v, salt + 50));
      if (!(++n & 3)) yield;
    }
  };
  let woods = false;
  for (const a of site.areaInfo) {
    if (a.b.maxX < x0 || a.b.minX > x1 || a.b.maxZ < z0 || a.b.minZ > z1 || a.area.landmark) continue;
    if (a.ground === 'wood') woods = true;
    const mine = (x: number, z: number) => site.areaAt(x, z)?.item === a.area;
    if (a.area.kind === 'field' && D.crops.length) {
      const tone = hashStr(a.area.id) % D.crops.length, [w, d, h] = D.crops[tone];
      yield* grid(w, d, 21, (x, z, r) => {
        if (mine(x, z) && site.inBounds(x, z, 1) && site.roadGap(x, z) > 1.5 && site.wallGap(x, z) > 2) put('crop', x, z, 0, w, h * (0.94 + r * 0.12), d, r, tone);
      }, a.b);
    } else if (has('prairie') && (a.ground === 'lawn' || a.ground === 'park') && /\b(prairie|meadow|savanna)\b/i.test(`${a.area.name ?? ''} ${a.area.tags?.landuse ?? ''}`)) {
      yield* grid(2.3, 2.3, 22, (x, z, r, s) => {
        x += r * 1.6; z += s * 1.6;
        if (mine(x, z) && site.free(x, z, 0.6, 1, 0.3)) put('prairie', x, z, r * 40, 1.6, 1.2, 1.6, s, Math.floor(noise2(x / 12, z / 12, 9) * 12 + r * 2.5));
      }, a.b);
    } else if (has('snow') && a.area.kind === 'parking' && a.size > 600) {
      const ring = a.area.polygon[0];
      for (const q of along([...ring, ring[0]], 24, hashStr(a.area.id) % 20)) {
        const r = hash2(q.x | 0, q.z | 0, 25);
        if (r > 0.6 || q.x < x0 || q.x >= x1 || q.z < z0 || q.z >= z1) continue;
        if (site.roadGap(q.x, q.z) > 2.5 && site.wallGap(q.x, q.z) > 4 && site.keepGap(q.x, q.z) > 2 && !L.near(q.x, q.z, 4).length) put('snow', q.x, q.z, yawFromDir(q.dz, -q.dx), 5.5, 1.6, 2.3, r, TONE.plowed);
      }
    } else if (has('snow') && (a.ground === 'lawn' || a.ground === 'park')) {
      yield* grid(16, 16, 24, (x, z, r, s) => {
        if (r > 0.35) return;
        x += s * 12; z += hash2(x | 0, z | 0, 3) * 12;
        if (site.roadGap(x, z) < 6 && mine(x, z) && site.free(x, z, 2.2, 4, 2) && !L.near(x, z, 3).length) put('snow', x, z, s * 40, 3.5, 0.6, 2.2, s, r < 0.15 ? TONE.heap : TONE.drift);
      }, a.b);
    }
  }
  if (has('leaves')) for (const t of L.near(x0 + size / 2, z0 + size / 2, size * 0.71)) {
    const sp = SPECIES[t.sp], r = hash2(t.roll, 7, 31);
    if (sp.evergreen || t.x < x0 || t.x >= x1 || t.z < z0 || t.z >= z1 || r > D.leafFall * (0.3 + (EARLY[sp.id] ?? 0.5))) continue;
    for (let n = 0; n < 2; n++) {
      const a = t.yaw + n * 2.6, d = t.radius * (0.4 + 0.2 * n), x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d, g = site.ground(x, z);
      if (g === 'blocked' || g === 'turf' || !site.free(x, z, 1.3, 2.2, 1)) continue;
      const pile = n === 1 && r < D.leafFall * 0.15 && g !== 'wood' && site.roadGap(x, z) < 8;
      put('leaves', x, z, a, 4, 0.5, 4, r, sp.id === 'ginkgo' ? TONE.ginkgo : pile ? TONE.pile : TONE.scatter);
    }
  }
  yield;
  if (has('tuft')) yield* grid(2.5, 2.5, 26, (x, z, r, s) => {
    if (r > 0.6) return;
    x += r * 3.5; z += s * 2.5;
    const rough = noise2(x / 25, z / 25, 6) > 0.6;
    if (!rough && !woods) return;
    const g = site.ground(x, z);
    if ((g === 'wood' || (g === 'open' && rough && site.roadGap(x, z) < 2.5 && site.wallGap(x, z) >= 12)) && !site.openGround(x, z) && site.free(x, z, 0.5, 1, 0.5)) put('tuft', x, z, s * 40, 0.7, 0.4, 0.7, s);
  });
}

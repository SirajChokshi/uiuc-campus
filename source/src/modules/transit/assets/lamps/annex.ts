import type { Building, WorldData, XZ } from '../../../../core/data.ts';
import { isDrivable, yawFromDir, type Geo } from '../../../../core/geo.ts';
import { Barriers, rect, touches, type Blob } from '../../clutter.ts';
import { SHELTER_DEPTH, bodyFoot, signFoot, type Site, type Surroundings } from '../../layout.ts';
import { busRoad, pose } from '../../path.ts';

export const ANNEXES: Record<string, string> = {
  'osm:way/1549619238': 'IU:2',
};

const unitsLen = (n: number) => 3.9 + (n - 1) * 4.3;

function boxOf(ring: XZ[]): Blob {
  let best: Blob | null = null;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const l = Math.hypot(ring[i][0] - ring[j][0], ring[i][1] - ring[j][1]);
    if (l < 0.3) continue;
    const ux = (ring[i][0] - ring[j][0]) / l, uz = (ring[i][1] - ring[j][1]) / l;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of ring) {
      const u = x * ux + z * uz, v = z * ux - x * uz;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const hu = (u1 - u0) / 2, hv = (v1 - v0) / 2, u = (u0 + u1) / 2, v = (v0 + v1) / 2;
    if (best && hu * hv >= best.hu * best.hv) continue;
    const x = u * ux - v * uz, z = u * uz + v * ux;
    best = hu >= hv ? rect(x, z, ux, uz, hu, hv) : rect(x, z, -uz, ux, hv, hu);
  }
  return best ?? rect(ring[0][0], ring[0][1], 1, 0, 0, 0);
}

function annex(b: Building, host: Site, data: WorldData, geo: Geo, around: Surroundings, claimed: ReadonlySet<string>): Site | null {
  const f = boxOf(b.polygon[0]), call = host.stop.calls[0];
  if (!call || f.hu < 1.5) return null;
  const q = call.pattern.path.at(call.pattern.calls[call.i].s, pose());
  const k = f.ux * q.dx + f.uz * q.dz < 0 ? -1 : 1, dx = f.ux * k, dz = f.uz * k;
  const road = geo.roadsNear(f.x, f.z, 24, busRoad).find((h) => Math.abs(h.dx * dx + h.dz * dz) > 0.7);
  if (!road) return null;
  const curb = (f.z - road.z) * dx - (f.x - road.x) * dz - road.road.width / 2;
  if (curb < 0) return null;
  const mine = new Set([...claimed, b.id]);
  const blobs = [...new Barriers(data, !around.props, !around.trees).near(f.x, f.z, 30), ...(around.blobs?.(f.x, f.z, 30, mine) ?? [])];
  const free = (o: Blob, pad: number) => !blobs.some((p) => touches(o, p, pad)) && !around.solid?.(o);
  const ground = (x: number, z: number, pad: number) => {
    const o = geo.buildingAt(x, z);
    return (!o || mine.has(o.id)) && !geo.roadsNear(x, z, 25, isDrivable).some((h) => h.dist < h.road.width / 2 + pad) && !around.street?.(x, z);
  };
  const at = (a: number, w: number): XZ => [f.x + dx * a + dz * w, f.z + dz * a - dx * w];
  const units = Math.min(4, Math.max(1, Math.floor((f.hu * 2 + 1.7) / 4.3)));
  for (let n = units; n >= 1; n--) for (const roomy of [true, false]) {
    const shelter = unitsLen(n);
    for (const w of [0, 0.3, -0.3, 0.6, -0.6]) for (const a of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2]) {
      const [sx, sz] = at(a, w), reach = Math.max(SHELTER_DEPTH / 2 + 0.2, curb - w);
      const spot = { shelter, sx, sz, sdx: dx, sdz: dz, reach };
      if (!free(roomy ? rect(sx, sz, dx, dz, shelter / 2 + 0.4, 1.25) : rect(sx, sz, dx, dz, shelter / 2, 0.82), 0)) continue;
      let ok = true;
      for (let i = 0; i <= n + 2 && ok; i++) for (const v of [-0.65, 0.65]) if (!ground(...at(a + (i / (n + 2) - 0.5) * (shelter - 0.2), w + v), -0.4)) { ok = false; break; }
      if (!ok) continue;
      const body = bodyFoot(spot);
      const m = (host.x - sx) * dx + (host.z - sz) * dz < 0 ? -1 : 1;
      for (const back of [Math.max(0.9, Math.min(1.2, reach - 1)), 1.6, 2.2]) for (const o of [2, 2.6, 3.2, -2, -2.6, -3.2, 4, -4]) {
        const [x, z] = at(a + m * Math.sign(o) * (shelter / 2 + Math.abs(o)), curb - back);
        const site: Site = { stop: host.stop, x, z, dx, dz, yaw: yawFromDir(dx, dz), curb: back, ...spot, bench: false, more: [], lines: host.lines };
        const foot = signFoot(site);
        if (touches(body, foot, 0.5) || !free(foot, 0.45) || !ground(x, z, 0.35)) continue;
        Object.defineProperty(site, 'lines', { get: () => host.lines, enumerable: true });
        return site;
      }
    }
  }
  return null;
}

export function annexes(sites: readonly Site[], data: WorldData, geo: Geo, around: Surroundings, claimed: Set<string>, list = ANNEXES): Site[] {
  const out: Site[] = [];
  for (const [id, stop] of Object.entries(list)) {
    if (claimed.has(id)) continue;
    const b = data.buildings?.find((o) => o.id === id), host = sites.find((s) => s.stop.data.id === stop);
    if (!b?.polygon?.[0]?.length || !host) continue;
    const site = annex(b, host, data, geo, around, claimed);
    if (site) { claimed.add(id); out.push(site); }
  }
  return out;
}

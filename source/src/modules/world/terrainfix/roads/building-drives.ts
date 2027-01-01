
import type { Zones } from '../../areas.ts';
import { other, outDir, type Edge, type GNode, type Graph } from '../../graph.ts';
import { markDriveEnd } from './aprons.ts';

const LONGEST = 15;
const REACH = 3, UNDER = 0.5;
const LANES = 8, STEP = 0.25;

const drives = (n: GNode) => n.edges.filter((e) => e.cls === 'drive' && !e.hidden);
const plain = (e: Edge) => e.kind === 'service' && !e.road.name && !e.bridge && !e.oneway && !e.layer && !e.tags.service && !e.tags.connector
  && !e.tags.tunnel && !e.tags.covered && e.hw >= 2.8 && (!e.road.sidewalk || e.road.sidewalk === 'none')
  && (!e.road.surface || /^(asphalt|concrete|paved)$/.test(e.road.surface));

function hostAt(e: Edge, n: GNode) {
  const all = drives(n), major = all.filter((q) => q.rank > 1);
  if (all.length < 3 || major.length !== 2) return undefined;
  const [a, b] = major.map((q) => outDir(q, n, Math.max(4, q.hw * 1.5))), d = outDir(e, n, Math.max(4, e.hw * 1.5));
  if (a[0] * b[0] + a[1] * b[1] >= -0.8 || Math.abs(a[0] * d[1] - a[1] * d[0]) < 0.7) return undefined;
  return major[0];
}

export function markBuildingDrives(g: Graph, zones: Zones, inside: (x: number, z: number) => boolean, skip: (x: number, z: number) => boolean) {
  for (const e of g.edges) {
    if (e.cls !== 'drive' || e.hidden || e.a === e.b || e.line.len > 30 || !plain(e)) continue;
    const end: 0 | 1 = drives(e.b).length === 1 ? 1 : 0;
    if (drives(end ? e.b : e.a).length !== 1) continue;
    const L = e.line, [x, z, tx, tz] = L.at(end ? L.len : 0), dx = end ? tx : -tx, dz = end ? tz : -tz;
    if (![0, 1, 2, REACH].some((f) => inside(x + dx * f, z + dz * f))) continue;

    const chain = [e];
    let cur = e, n = end ? e.a : e.b, len = L.len, host = hostAt(cur, n);
    while (!host && len < 30 && chain.length < 4) {
      const all = drives(n);
      if (all.length !== 2) break;
      cur = all[0] === cur ? all[1] : all[0];
      if (!plain(cur)) break;
      chain.push(cur); len += cur.line.len; n = other(cur, n);
      host = hostAt(cur, n);
    }
    if (!host || host.bridge || host.layer) continue;
    const open = len - host.hw;
    if (open > LONGEST || open < 1) continue;
    const [mx, mz] = L.at(L.len / 2), q = zones.at(mx, mz);
    if ((q?.hard && q.a.kind !== 'parking') || q?.water || skip(x, z) || skip(mx, mz)) continue;

    const back: number[] = [];
    for (let k = 0; k <= LANES; k++) {
      const side = ((2 * k) / LANES - 1) * (e.hw - 0.3);
      const at = (b: number) => inside(x - dx * b - tz * side, z - dz * b + tx * side);
      let b = -REACH;
      while (b <= 4 && !at(b)) b += STEP;
      if (b > 4) { back.push(0); continue; }
      while (b < 4 && at(b + STEP)) b += STEP;
      back.push(b - UNDER);
    }
    if (Math.max(...back) - Math.min(...back) > 3) back.fill(0);
    for (const c of chain) c.tags = { ...c.tags, service: 'driveway' };
    markDriveEnd(e, { end, back });
  }
}

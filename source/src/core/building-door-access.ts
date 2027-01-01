
import type { ResolvedGrounds } from './building-grounds.ts';
import type { Bounds, Building, Road, WorldData, XZ } from './data.ts';
import { boundsOf, inPolygon, yawForward } from './geo.ts';

export interface DoorAccess { door: XZ; path: XZ[] }
export interface LaidAccess { of: string; door: XZ; path: XZ[]; b: Bounds }

export const WAY_HALF = 0.45;
const MAX = 4, MAX_LEN = 25, START = 3, AWAY = 3.5, PORCH = 6;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isPt = (v: unknown): v is XZ => Array.isArray(v) && v.length === 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]);
const fmt = (p: XZ) => `(${p[0].toFixed(1)}, ${p[1].toFixed(1)})`;
const dist = (a: XZ, b: XZ) => Math.hypot(b[0] - a[0], b[1] - a[1]);
function segDist(x: number, z: number, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l)) : 0;
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
const side = (a: XZ, b: XZ, c: XZ) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const cross = (a: XZ, b: XZ, c: XZ, d: XZ) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
const gap = (a: XZ, b: XZ, c: XZ, d: XZ) => (cross(a, b, c, d) ? 0 : Math.min(segDist(a[0], a[1], c, d), segDist(b[0], b[1], c, d), segDist(c[0], c[1], a, b), segDist(d[0], d[1], a, b)));
const along = (p: XZ[], fn: (a: XZ, b: XZ) => boolean) => p.some((b, i) => i > 0 && fn(p[i - 1], b));
const meets = (p: XZ[], r: XZ[], m: number) => along(p, (a, b) => inPolygon([r], a[0], a[1]) || inPolygon([r], b[0], b[1]) || r.some((c, i) => gap(a, b, c, r[(i + 1) % r.length]) < m));

export interface AccessSite {
  G: ResolvedGrounds; b: Building; data: WorldData;
  attempt: (label: string, fn: () => string | void) => void;
  no: (why: string) => never;
  spot: (x: number, z: number) => void;
  shells: (q: Bounds) => { b: Building }[];
  ways: (q: Bounds) => { r: Road }[];
}

export function layAccess(list: unknown, S: AccessSite) {
  const { G, b, data, no } = S;
  if (!Array.isArray(list)) return no('"doorAccess" must be a list');
  if (list.length > MAX) no(`"doorAccess" has more than ${MAX} entries`);
  list.forEach((v, i) => S.attempt(`doorAccess[${i}]`, () => {
    if (!isObj(v) || !isPt(v.door) || !Array.isArray(v.path) || v.path.length < 2 || v.path.length > 10 || !v.path.every(isPt)) return no('expected {"door": [x, z], "path": [[x, z], ...]} with 2 to 10 points');
    for (const k of Object.keys(v)) if (k !== 'door' && k !== 'path') no(`unknown field "${k}"`);
    const named = v.door, path: XZ[] = (v.path as XZ[]).map(([x, z]) => [x, z]), end = path[path.length - 1];
    const e = (b.entrances ?? []).filter((o) => isPt(o?.at) && dist(o.at, named) < 1).sort((m, n) => dist(m.at, named) - dist(n.at, named))[0] ?? no(`no door of this building within 1 m of ${fmt(named)}`);
    const door: XZ = [e.at[0], e.at[1]];
    if (G.access.some((o) => dist(o.door, door) < 0.1)) no(`the door at ${fmt(door)} already has a way`);
    if (dist(path[0], door) > START) no(`the path starts ${dist(path[0], door).toFixed(1)} m from the door; start within ${START} m`);
    if (dist(end, door) < AWAY) no(`the path ends ${dist(end, door).toFixed(1)} m from the door; lead it at least ${AWAY} m away`);
    S.spot(end[0], end[1]);
    const [fx, fz] = yawForward(e.yaw ?? 0);
    if ((path[0][0] - door[0]) * fx + (path[0][1] - door[1]) * fz > 0.05) path.unshift(door);
    const q = boundsOf(path);
    let len = 0, out = false;
    for (let k = 1; k < path.length; k++) {
      const l = dist(path[k - 1], path[k]), n = Math.max(1, Math.ceil(l / 0.25));
      for (let m = 0; m <= n; m++) {
        const p: XZ = [path[k - 1][0] + ((path[k][0] - path[k - 1][0]) * m) / n, path[k - 1][1] + ((path[k][1] - path[k - 1][1]) * m) / n];
        if (!inPolygon(b.polygon, p[0], p[1])) out = true;
        else if (out || len + (l * m) / n > PORCH) no(`${fmt(p)} lies inside the building`);
        if (G.onApron(p[0], p[1])) no(`${fmt(p)} is on an apron or ramp`);
        if (G.homeAt(p[0], p[1])) no(`${fmt(p)} is on home grounds`);
      }
      len += l;
    }
    if (len > MAX_LEN) no(`a way to a door is at most ${MAX_LEN} m long`);
    for (const { b: o } of S.shells(q)) if (o.id !== b.id && meets(path, o.polygon[0], WAY_HALF)) no(`the path runs into ${o.name || o.id}`);
    for (const t of G.terraces) if (meets(path, t.ring, WAY_HALF)) no('the path runs over a terrace');
    for (const { r } of S.ways(q)) if (r.kind === 'rail' && along(path, (a, c) => along(r.points, (g, h) => gap(a, c, g, h) < 2))) no('the path crosses a railway');
    for (const p of data.props ?? []) {
      if (!((p?.points?.length ?? 0) > 1) || !/fence|wall|hedge|chain/.test(p.kind) || (G.edits.has(p.id) && !G.edits.get(p.id)!.to)) continue;
      if (along(path, (a, c) => along(p.points!, (g, h) => gap(a, c, g, h) < WAY_HALF))) no(`the path runs into ${p.kind} ${p.id}`);
    }
    for (const h of G.hedges) if (along(path, (a, c) => along(h.path, (g, k) => gap(a, c, g, k) < WAY_HALF + h.width / 2))) no('the path runs into a hedge');
    if (G.plants.some((p) => p.height > 0.6 && along(path, (a, c) => segDist(p.x, p.z, a, c) < WAY_HALF + p.width * 0.3))) no('the path runs into a plant');
    G.access.push({ of: b.id, door, path, b: q });
    along(path, (a, c) => {
      const l = dist(a, c);
      if (l < 0.05) return false;
      const ux = ((c[0] - a[0]) / l) * 0.8, uz = ((c[1] - a[1]) / l) * 0.8, ring: XZ[] = [[a[0] - ux - uz, a[1] - uz + ux], [c[0] + ux - uz, c[1] + uz + ux], [c[0] + ux + uz, c[1] + uz - ux], [a[0] - ux + uz, a[1] - uz - ux]];
      G.addClearing({ ring, b: boundsOf(ring) });
      return false;
    });
    return `frees the front of the door at ${fmt(door)}; the way to it runs ${len.toFixed(1)} m from ${fmt(end)}`;
  }));
}

export const waived = (G: ResolvedGrounds | undefined, of: string, at: XZ, slack = 0.1) => !!G?.access.some((o) => o.of === of && dist(o.door, at) < slack);

export function onAccess(G: ResolvedGrounds, x: number, z: number, r: number) {
  for (const o of G.access) {
    const m = WAY_HALF + r, q = o.b;
    if (x < q.minX - m || x > q.maxX + m || z < q.minZ - m || z > q.maxZ + m) continue;
    if (along(o.path, (a, c) => segDist(x, z, a, c) < m)) return `blocks the way to the door at ${fmt(o.door)}`;
  }
  return '';
}

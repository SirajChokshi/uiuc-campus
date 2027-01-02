import { groundFits } from '../../core/chapel-shape.ts';
import type { Area, Building, Prop, Road, XZ } from '../../core/data.ts';
import type { GroundPatch } from './api.ts';
import { KNOWN_DRIVES, KNOWN_GROUNDS, KNOWN_PROPS, KNOWN_SURFACES, KNOWN_TAGS, MOVED_PROPS } from './grounds-known.ts';
import { surfaceOf, surf } from './surfaces.ts';
import { beneath } from './terrainfix/layers/order.ts';
import { area, clamp, cleanRing, dedupe, dist, edgeDist, inPoly, inRing, lerp, offsetLine, segDist, segX } from './util.ts';

export interface Treatment {
  surface?: string;
  size?: [number, number];
  radius?: number;
  offset?: [number, number];
  yaw?: number;
  polygon?: XZ[];
  path?: XZ[];
  width?: number;
  border?: number;
  felled?: boolean;
}

export interface Grounds { id: string; prop_id?: string; at?: XZ; yaw?: number; ground: Treatment[] }
export interface Known {   yields?: boolean; prop?: string; building?: string; area?: string; at: XZ; door?: XZ; yaw?: number; ground: Treatment[];   beneath?: boolean }
export interface Patch extends GroundPatch { surface?: string; border: number; order: number; beneath?: boolean; finish?: string }

const pair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length >= 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]);
const points = (v: unknown): XZ[] => (Array.isArray(v) ? v.filter(pair).map(([x, z]) => [x, z]) : []);
const num = (v: unknown, or = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : or);
const NONE = surf('solid', '');

export const treatmentsOf = (raw: unknown): Treatment[] => [raw].flat().filter((t): t is Treatment => !!t && typeof t === 'object');

export function outlineOf(t: Treatment, at?: XZ, yaw = 0): XZ[] {
  if (t.polygon) return cleanRing(points(t.polygon));
  if (t.path) {
    const p = dedupe(points(t.path)), h = clamp(num(t.width, 1.8), 0.5, 20) / 2;
    return p.length < 2 ? [] : cleanRing([...offsetLine(p, h), ...offsetLine(p, -h).reverse()]);
  }
  if (!at) return [];
  const [right, fwd] = pair(t.offset) ? t.offset : [0, 0], c = Math.cos(yaw), s = Math.sin(yaw);
  const x = at[0] + right * c - fwd * s, z = at[1] - right * s - fwd * c;
  const r = Math.min(num(t.radius), 50);
  if (r > 0) {
    const n = clamp(Math.round(r * 8), 16, 48);
    return Array.from({ length: n }, (_, i): XZ => [x + Math.cos((i / n) * Math.PI * 2) * r, z + Math.sin((i / n) * Math.PI * 2) * r]);
  }
  if (!pair(t.size)) return [];
  const w = clamp(t.size[0], 0, 100) / 2, d = clamp(t.size[1], 0, 100) / 2, a = yaw + num(t.yaw), ca = Math.cos(a), sa = Math.sin(a);
  return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([u, v]): XZ => [x + u * ca + v * sa, z - u * sa + v * ca]);
}

const HARD = new Set(['asphalt', 'concrete', 'sidewalk', 'pavers', 'limestone']);

export function patchesOf(areas: Area[], props: Prop[], buildings: Building[], sites: Grounds[] = [], covered?: Set<string>): Patch[] {
  const out: Patch[] = [];
  let byId: Map<string, Prop> | undefined;
  const find = (id: string) => (byId ??= new Map(props.filter((p) => p?.at).map((p) => [p.id, p]))).get(id);
  const add = (g: Grounds, at: XZ, yaw: number) => g.ground.forEach((t, i) => {
    const ring = outlineOf(t, at, yaw);
    if (ring.length < 3 || Math.abs(area(ring)) < 1) return;
    const s = typeof t.surface === 'string' ? surfaceOf(t.surface, NONE) : NONE;
    const edge = t.path ? 0 : HARD.has(s.key) ? 0.3 : s.key === 'gravel' || s.key === 'mulch' ? 0.12 : 0;
    out.push({ id: `${g.id}#${i}`, polygon: [ring], clear: s.key !== 'grass', surface: s === NONE ? undefined : t.surface, border: clamp(num(t.border, edge), 0, 1), order: i, ...(t.felled === true ? { felled: true } : {}) });
  });
  for (const g of KNOWN_GROUNDS) {
    if (g.yields && g.building && covered?.has(g.building)) continue;
    const [x, z] = g.at;
    let p: Prop | undefined;
    if (g.prop) { p = find(g.prop); if (!p || dist(p.at, g.at) > 5) continue; }
    else {
      const host = g.area ? areas.find((a) => a?.id === g.area)?.polygon : buildings.find((b) => b?.id === g.building)?.polygon;
      if (!host || !(host[0]?.length >= 3) || (!inPoly(host, x, z) && (g.area || edgeDist(host, x, z) > 40))) continue;
      if (g.building && !buildings.some((b) => b?.id === g.building && groundFits(b))) continue;
      const door = g.door;
      if (door && !buildings.find((b) => b?.id === g.building)?.entrances?.some((e) => e?.at && dist(e.at, door) < 1)) continue;
    }
    if (!g.area && areas.some((a) => a.kind === 'plaza' && a.polygon?.[0]?.length >= 3 && inPoly(a.polygon, x, z))) continue;
    const from = out.length;
    add({ ...g, id: g.prop ?? g.building ?? g.area! }, g.at, g.yaw ?? p?.yaw ?? 0);
    if (g.beneath) for (let i = from; i < out.length; i++) out[i].beneath = true;
  }
  const known = out.length;
  for (const g of sites) {
    const p = g.prop_id ? find(g.prop_id) : undefined, at = g.at ?? p?.at;
    if (at && !p?.landmark) add(g, at, g.yaw ?? p?.yaw ?? 0);
  }
  return known && known < out.length ? beneath(out.slice(0, known), out.slice(known)) : out;
}

export function withKnownProps(props: Prop[], buildings: Building[]): Prop[] {
  if (props.some((p) => p && KNOWN_TAGS[p.id])) props = props.map((p) => (p && KNOWN_TAGS[p.id] ? { ...p, tags: { ...KNOWN_TAGS[p.id], ...p.tags } } : p));
  for (const { building, id, at, to, yaw, height, tags } of MOVED_PROPS) {
    const i = props.findIndex((p) => p?.id === id && p.at && dist(p.at, at) < 1);
    if (i < 0 || !buildings.some((b) => b?.id === building)) continue;
    props = props.slice();
    const p: Prop = { ...props[i], at: to };
    if (yaw !== undefined) p.yaw = yaw;
    if (height !== undefined) p.height = height;
    if (tags) p.tags = { ...p.tags, ...tags };
    props[i] = p;
  }
  const more: Prop[] = [];
  for (const { building, ...p } of KNOWN_PROPS) {
    const b = buildings.find((o) => o?.id === building);
    if (b && b.polygon?.[0]?.length >= 3 && edgeDist(b.polygon, p.at[0], p.at[1]) < 15 && !props.some((q) => q?.kind === p.kind && q.at && dist(q.at, p.at) < 3)) more.push(p);
  }
  return more.length ? [...props, ...more] : props;
}

export function notch(ring: XZ[], cut: XZ[]): XZ[] | undefined {
  const hits: { a: number; b: number; p: XZ }[] = [];
  const next = (r: XZ[], i: number) => r[(i + 1) % r.length];
  ring.forEach((u, i) => cut.forEach((v, j) => {
    const w = next(ring, i), x = segX(u, w, v, next(cut, j));
    const p: XZ | null = x && [lerp(u[0], w[0], x[0]), lerp(u[1], w[1], x[0])];
    if (x && p && !hits.some((h) => dist(h.p, p) < 1e-6)) hits.push({ a: i + x[0], b: j + x[1], p });
  }));
  if (hits.length !== 2) return undefined;
  const walk = (r: XZ[], from: number, to: number) => {
    const out: XZ[] = [], end = to < from ? to + r.length : to;
    for (let k = Math.floor(from) + 1; k <= end; k++) out.push(r[k % r.length]);
    return out;
  };
  const inside = (r: XZ[], s: XZ[]) => inRing(r, (s[0][0] + s[1][0]) / 2, (s[0][1] + s[1][1]) / 2);
  const run = (r: XZ[], k: 'a' | 'b', from: (typeof hits)[0], to: (typeof hits)[0]) => [from.p, ...walk(r, from[k], to[k]), to.p];
  const [out1, in1] = inside(cut, run(ring, 'a', hits[0], hits[1])) ? hits : [hits[1], hits[0]];
  const fwd = run(cut, 'b', out1, in1), bite = inside(ring, fwd) ? fwd : run(cut, 'b', in1, out1).reverse();
  return cleanRing([...bite, ...walk(ring, in1.a, out1.a)]);
}

export function withKnownSurfaces(roads: Road[]): Road[] {
  let out = roads;
  roads.forEach((r, i) => {
    if (r.surface || !r.points) return;
    const drive = r.kind === 'footway' && r.id ? KNOWN_DRIVES[r.id.split('#')[0]] : undefined;
    if (drive) {
      if (out === roads) out = [...roads];
      out[i] = { ...r, kind: 'service', width: drive, lanes: 1, speedLimit: 4.5, sidewalk: 'none', surface: 'concrete:plates', tags: { service: 'driveway' } };
      return;
    }
    const k = KNOWN_SURFACES.find((q) => (r.id === q.way || r.id.startsWith(`${q.way}#`)) && r.points.some((p, j) => j > 0 && segDist(q.at[0], q.at[1], r.points[j - 1], p) < 3));
    if (!k) return;
    if (out === roads) out = [...roads];
    out[i] = { ...r, surface: k.surface };
  });
  return out;
}


import type { Building, Polygon, XZ } from '../core/data.ts';
import { boundsOf, inPolygon, ringArea, yawForward } from '../core/geo.ts';

type Any = any;

export interface HomeView {
  at: [number, number, number];
  ground: number;
  eyes: number[][];
  walls: Float32Array;
  roofs: Float32Array;
  sun?: number[];
}

export interface Pane { x: number; y: number; z: number; nx: number; nz: number; w: number; room: string; level: number }
export interface Surroundings { near(x: number, z: number, r: number): Iterable<Building>; ground(x: number, z: number): number }

const HALF = 1.35;
const NEAR = 14;
const JOIN = 6;
const MOST = 10;
const REACH = 600;
const TRUST = 0.9, TRIM = 0.5;
const OPEN = /^(canopy|greenhouse|stadium|arena|parking|utility|other)$/;

const list = (v: unknown): Any[] => (Array.isArray(v) ? v.filter((q) => q && typeof q === 'object') : []);
const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const vec = (v: unknown, n: number): number[] | null => (Array.isArray(v) && v.length >= n && v.slice(0, n).every(Number.isFinite) ? v : null);
const poly = (v: unknown): v is Polygon => Array.isArray(v) && Array.isArray(v[0]) && v[0].length >= 3;

export function panesOf(extra: unknown): { panes: Pane[]; rooms: { id: string; level: number; poly: Polygon }[]; floors: { level: number; y: number }[] } {
  const x = (extra ?? {}) as Any, o = vec(x.placement?.position, 3) ?? [0, 0, 0], yaw = num(x.placement?.yaw), c = Math.cos(yaw), s = Math.sin(yaw);
  const W = (u: number, v: number): XZ => [o[0] + u * c + v * s, o[2] - u * s + v * c];
  const rooms = list(x.rooms).filter((r) => poly(r.polygon)).map((r) => ({ id: String(r.id ?? ''), level: num(r.level), poly: (r.polygon as Polygon).map((ring) => ring.map(([u, v]) => W(u, v))) as Polygon }));
  const floors = list(x.floors).map((f) => ({ level: num(f.level), y: o[1] + num(f.y) })).sort((a, b) => a.y - b.y);
  const panes: Pane[] = [];
  for (const w of list(x.windows)) {
    const l = vec(w.local, 3), p = vec(w.position, 3);
    if (!l && !p) continue;
    const [px, pz] = l ? W(l[0], l[2]) : [p![0], p![2]], py = l ? o[1] + l[1] : p![1], level = num(w.level), room = String(w.roomId ?? '');
    let [nx, nz] = yawForward(num(w.yaw) + (l ? yaw : 0));
    const mine = rooms.filter((r) => r.level === level && (!room || r.id === room));
    const inside = (k: number) => mine.some((r) => inPolygon(r.poly, px + nx * k, pz + nz * k));
    const ahead = inside(0.8) || inside(1.6), back = inside(-0.8) || inside(-1.6);
    if (ahead && !back) { nx = -nx; nz = -nz; }
    else if (ahead === back && mine.length) {
      const ring = mine[0].poly[0];
      const cx = ring.reduce((t, q) => t + q[0], 0) / ring.length, cz = ring.reduce((t, q) => t + q[1], 0) / ring.length;
      if ((px - cx) * nx + (pz - cz) * nz < 0) { nx = -nx; nz = -nz; }
    }
    panes.push({ x: px, y: py, z: pz, nx, nz, w: num(w.width, 1.2), room, level });
  }
  for (const e of [x.door, ...list(x.entrances)]) {
    const at = vec(e?.at, 2);
    if (!at || !(e.portal?.glazing || e.patio)) continue;
    const y = num(e.y, o[1]), level = floors.filter((f) => f.y <= y + 0.5).at(-1)?.level ?? 0, [nx, nz] = yawForward(num(e.yaw));
    const room = rooms.find((r) => r.level === level && inPolygon(r.poly, at[0] - nx, at[1] - nz))?.id ?? '';
    panes.push({ x: at[0], y: y + 1.5, z: at[1], nx, nz, w: num(e.width, num(e.portal?.width, 1.5)), room, level });
  }
  return { panes, rooms, floors };
}

export function eyesOf(panes: Pane[], x: number, y: number, z: number, room = ''): number[][] {
  const d = (p: Pane) => Math.hypot(p.x - x, p.z - z);
  let use = panes.filter((p) => Math.abs(p.y - (y + 1.5)) < 2.2 && ((room && p.room === room) || d(p) < NEAR));
  if (!use.length) use = panes.filter((p) => Math.abs(p.y - (y + 1.5)) < 2.2).sort((a, b) => d(a) - d(b)).slice(0, 4);
  use.sort((a, b) => Number(b.room === room) - Number(a.room === room) || d(a) - d(b));
  const eyes: number[][] = [];
  for (const p of use) {
    const ex = p.x + p.nx * 0.6, ez = p.z + p.nz * 0.6;
    if (eyes.some((e) => e[3] * p.nx + e[4] * p.nz > 0.9 && Math.hypot(e[0] - ex, e[2] - ez) < JOIN)) continue;
    eyes.push([ex, p.y, ez, p.nx, p.nz, HALF]);
    if (eyes.length >= MOST) break;
  }
  return eyes;
}

export function wallsAround(S: Surroundings, x: number, z: number, eyes: number[][]): Pick<HomeView, 'walls' | 'roofs'> {
  const out: number[] = [], roofs: number[] = [];
  const add = (p: Polygon, top: number) => {
    for (const r of p) for (let i = 0, j = r.length - 1; i < r.length; j = i++) out.push(r[j][0], r[j][1], r[i][0], r[i][1], top);
  };
  for (const b of S.near(x, z, REACH)) {
    if (!poly(b.polygon)) continue;
    const base = Number.isFinite(b.baseY) ? b.baseY : S.ground(b.polygon[0][0][0], b.polygon[0][0][1]);
    const B = boundsOf(b.polygon[0]);
    roofs.push(B.minX, B.minZ, B.maxX, B.maxZ, base + Math.max(num(b.height), ...(b.parts ?? []).map((q) => num(q.height))) + num(b.roof?.height, 3));
    if (OPEN.test(b.kind) || b.openings?.length || !(b.height > 3)) continue;
    if (eyes.some((e) => inPolygon(b.polygon, e[0], e[2]))) continue;
    const top = (h: number) => base + h * TRUST - TRIM;
    const parts = (b.parts ?? []).filter((q) => poly(q.polygon) && !(q.minHeight > 1) && q.height > 3);
    if (parts.length) { for (const q of parts) add(q.polygon, top(q.height)); continue; }
    if (b.parts?.length) continue;
    add(b.polygon, top(b.height));
  }
  return { walls: Float32Array.from(out), roofs: Float32Array.from(roofs) };
}

export function homeView(extra: unknown, x: number, y: number, z: number, S: Surroundings): HomeView {
  const { panes, rooms, floors } = panesOf(extra);
  const level = floors.filter((f) => f.y <= y + 0.5).at(-1)?.level ?? 0;
  const room = rooms.filter((r) => r.level === level && inPolygon(r.poly, x, z)).sort((a, b) => Math.abs(ringArea(a.poly[0])) - Math.abs(ringArea(b.poly[0])))[0]?.id ?? '';
  let eyes = eyesOf(panes, x, y, z, room);
  if (!eyes.length) eyes = [[x, y + 1.6, z, 0, -1, 4]];
  return { at: [x, y + 1.6, z], ground: Math.min(y, S.ground(x, z)), eyes, ...wallsAround(S, x, z, eyes) };
}

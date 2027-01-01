import type { Polygon } from '../../../../core/data.ts';
import { inPolygon, yawForward } from '../../../../core/geo.ts';
import type { Bulb, Pane, Space, V3 } from './volume.ts';

type Obj = Record<string, any>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const num = (v: unknown, d: number) => (fin(v) ? v : d);
const id = (v: unknown) => (typeof v === 'string' ? v : fin(v) ? String(v) : '');
const p3 = (v: unknown): V3 | null => (Array.isArray(v) && v.length === 3 && v.every(fin) ? [v[0], v[1], v[2]] : null);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export function tintOf(hex: unknown): V3 {
  const m = typeof hex === 'string' ? /^#?([0-9a-f]{6})$/i.exec(hex) : null;
  const v = m ? parseInt(m[1], 16) : 0xffe2bd;
  const c = [v >> 16, (v >> 8) & 255, v & 255].map((x) => (x / 255) ** 2.2);
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] || 1;
  return c.map((x) => Math.min(2.5, x / l)) as V3;
}

export const RESHAPE = { bare: 1, evened: 0.95, baked: 0.85, authored: 0.7 };

export interface Read { panes: Pane[]; bulbs: Bulb[]; reshape: number; listed: boolean }

function level(bulbs: Bulb[]) {
  const s = bulbs.map((b) => b.power).sort((a, b) => a - b), mid = s[s.length >> 1] || 1;
  for (const b of bulbs) b.power = clamp(Math.sqrt(b.power / mid), 0.5, 1.6);
  return bulbs;
}

export function readHome(extra: unknown, lv: number): Read {
  const x = obj(extra), pl = obj(x.placement), o = p3(pl.position) ?? [0, 0, 0], yaw = num(pl.yaw, 0), c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (v: Obj): V3 | null => {
    const l = p3(v.local);
    return l ? [o[0] + l[0] * c + l[2] * s, o[1] + l[1], o[2] - l[0] * s + l[2] * c] : p3(v.position);
  };
  const bake = obj(x.bakedLight), home = new Set(list(x.rooms).filter((r) => r.inHome === true).map((r) => id(r.id)));
  const byDay = (room: string) => clamp(num(fin(bake.daytimeLamps) ? bake.daytimeLamps : obj(bake.daytimeLamps)[room] ?? obj(bake.daytimeLamps)['*'], 1), 0, 1);
  const panes: Pane[] = [], bulbs: Bulb[] = [];
  for (const w of list(x.windows)) {
    const p = at(w); if (!p || num(w.level, 0) !== lv) continue;
    const [nx, nz] = yawForward(num(w.yaw, 0) + yaw);
    panes.push({ x: p[0], y: p[1], z: p[2], nx, nz, w: num(w.width, 1.2), h: num(w.height, 1.4), room: id(w.roomId) });
  }
  for (const l of list(x.lights)) {
    const p = at(l); if (!p || num(l.level, 0) !== lv || l.outdoor === true || l.daylight === true) continue;
    const room = id(l.roomId), power = num(l.intensity, 1);
    if (power <= 0) continue;
    bulbs.push({ x: p[0], y: p[1], z: p[2], rgb: tintOf(l.color), power, range: num(l.range, 7), room, switched: typeof l.switchable === 'boolean' ? l.switchable : home.has(room), byDay: byDay(room) });
  }
  const baked = x.hifi === true && Object.keys(obj(bake.maps)).length > 0;
  return { panes, bulbs: level(bulbs), reshape: !baked ? RESHAPE.bare : bake.normalize === false ? RESHAPE.baked : RESHAPE.evened, listed: list(x.windows).length > 0 };
}

export function followsHour(spec: unknown) {
  const x = obj(spec), all = [x, ...list(x.parts)].flatMap((o) => [...list(o.lightmaps), ...Object.values(obj(o.lightmapsLod)).flatMap(list)]);
  return !all.length || all.some((m) => m.content === 'lamps' || !!m.daylight);
}

export function readAuthored(spec: unknown, o: V3, lv: number, floor: number, height: number, shut: boolean): Read {
  const x = obj(spec), panes: Pane[] = [], bulbs: Bulb[] = [];
  const at = (v: Obj, dy: number): V3 | null => {
    const a = v.at;
    if (!Array.isArray(a) || !a.every(fin)) return null;
    if (a.length === 3) return [o[0] + a[0], o[1] + a[1], o[2] + a[2]];
    return a.length === 2 ? [o[0] + a[0], fin(v.y) ? o[1] + v.y : floor + dy, o[2] + a[1]] : null;
  };
  const open = new Set(list(x.rooms).filter((r) => r.sealed === false).map((r) => id(r.id)));
  for (const w of list(x.windows)) {
    const p = at(w, fin(w.yaw) ? 1.6 : 3); if (!p) continue;
    const h = clamp(num(w.height, 1.8), 0.2, 40), mine = !fin(w.level) ? p[1] > floor && p[1] < floor + height : w.level === lv;
    if (!mine && !(fin(w.yaw) && p[1] + h / 2 > floor + 1 && p[1] - h / 2 < floor + height)) continue;
    if (shut && !open.has(id(w.roomId))) continue;
    const [nx, nz] = fin(w.yaw) ? yawForward(w.yaw) : [0, 0];
    panes.push({ x: p[0], y: p[1], z: p[2], nx, nz, w: clamp(num(w.width, 1.5), 0.2, 60), h, room: mine ? id(w.roomId) : '' });
  }
  for (const l of list(x.lights)) {
    const p = at(l, 2.6), power = num(l.intensity, 3);
    if (!p || power <= 0 || (fin(l.level) ? l.level !== lv : p[1] < floor || p[1] > floor + height)) continue;
    bulbs.push({ x: p[0], y: p[1], z: p[2], rgb: tintOf(l.color ?? '#ffe6c4'), power, range: num(l.range, 10), room: id(l.roomId), switched: false, byDay: 1 });
  }
  return { panes, bulbs: level(bulbs), reshape: RESHAPE.authored, listed: true };
}

export function findPanes(tris: ArrayLike<number>, rooms: Space[]): Pane[] {
  interface Bit { nx: number; nz: number; d: number; u0: number; u1: number; v0: number; v1: number }
  const groups = new Map<string, Bit[]>();
  for (let t = 0; t + 8 < tris.length; t += 9) {
    const ax = tris[t], ay = tris[t + 1], az = tris[t + 2];
    const e = [tris[t + 3] - ax, tris[t + 4] - ay, tris[t + 5] - az], f = [tris[t + 6] - ax, tris[t + 7] - ay, tris[t + 8] - az];
    let nx = e[1] * f[2] - e[2] * f[1], nz = e[0] * f[1] - e[1] * f[0];
    const ny = e[2] * f[0] - e[0] * f[2], l = Math.hypot(nx, nz);
    if (l < 1e-4 || Math.abs(ny) > l * 0.2) continue;
    nx /= l; nz /= l;
    if (nx < -1e-3 || (Math.abs(nx) <= 1e-3 && nz < 0)) { nx = -nx; nz = -nz; }
    const d = ax * nx + az * nz, us = [0, 3, 6].map((i) => -tris[t + i] * nz + tris[t + i + 2] * nx), vs = [ay, tris[t + 4], tris[t + 7]];
    const key = `${Math.round(Math.atan2(nz, nx) * 20)},${Math.round(d / 0.15)}`;
    let g = groups.get(key); if (!g) groups.set(key, (g = []));
    g.push({ nx, nz, d, u0: Math.min(...us), u1: Math.max(...us), v0: Math.min(...vs), v1: Math.max(...vs) });
  }
  const out: Pane[] = [];
  const roomAt = (x: number, z: number) => rooms.find((r) => inPolygon(r.poly as Polygon, x, z));
  for (const g of groups.values()) {
    g.sort((a, b) => a.u0 - b.u0);
    const merged: Bit[] = [];
    for (const b of g) {
      const m = merged.find((q) => b.u0 <= q.u1 + 0.25 && b.v0 <= q.v1 + 0.25 && b.v1 >= q.v0 - 0.25);
      if (m) { m.u1 = Math.max(m.u1, b.u1); m.v0 = Math.min(m.v0, b.v0); m.v1 = Math.max(m.v1, b.v1); } else merged.push({ ...b });
    }
    for (const m of merged) {
      const w = m.u1 - m.u0, h = m.v1 - m.v0, y = (m.v0 + m.v1) / 2;
      if (w < 0.5 || h < 0.5) continue;
      const parts = Math.max(1, Math.round(w / 4));
      for (let i = 0; i < parts; i++) {
        const u = m.u0 + ((i + 0.5) / parts) * w, x = m.nx * m.d - m.nz * u, z = m.nz * m.d + m.nx * u;
        const side = (s: number) => [0.5, 1, 1.5].map((t) => roomAt(x + m.nx * t * s, z + m.nz * t * s)).find(Boolean);
        const a = side(1), b = side(-1);
        if (!a === !b) continue;
        const r = (a ?? b)!, s = a ? 1 : -1;
        if (y < r.y || y > r.y + r.h + 0.3) continue;
        out.push({ x, y, z, nx: m.nx * s, nz: m.nz * s, w: w / parts, h, room: r.id });
      }
    }
  }
  return out;
}

import type { Building, XZ } from '../../core/data.ts';
import { inPolygon, yawFromDir } from '../../core/geo.ts';
import type { InteriorsEntrance } from '../interiors/api.ts';
import type { HeroDoor } from './api.ts';

type Door = InteriorsEntrance;
const MATCH = 12;
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const PASSAGE = /\b(?:entrance|entry|door|doorway|access|passage|way)\s+(from|via|through|to|into)\s/i;

export function wallNear(b: Building, [x, z]: XZ) {
  let best = { d: Infinity, yaw: 0 };
  for (const r of b.polygon) for (let i = 0; i < r.length; i++) {
    const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length], ex = bx - ax, ez = bz - az, l = Math.hypot(ex, ez);
    if (l < 1e-6) continue;
    const t = Math.min(l, Math.max(0, ((x - ax) * ex + (z - az) * ez) / l)), px = ax + (ex / l) * t, pz = az + (ez / l) * t, d = Math.hypot(x - px, z - pz);
    if (d >= best.d) continue;
    let nx = -ez / l, nz = ex / l;
    if (inPolygon(b.polygon, px + nx * 0.1, pz + nz * 0.1)) { nx = -nx; nz = -nz; }
    best = { d, yaw: yawFromDir(nx, nz) };
  }
  return best;
}

export interface DoorSite {
  origin: [number, number, number];
  buildings: Building[];
  old: (b: Building) => Door[];
  doors: HeroDoor[];
  replace: boolean;
  terrain: (x: number, z: number) => number;
  fit?: (list: Door[]) => Door[];
  say: (s: string) => void;
}

export function mergeDoors(s: DoorSite): Map<string, Door[]> {
  const [ox, oy, oz] = s.origin, out = new Map<string, Door[]>();
  if (!s.buildings.length) return out;
  const bare = (b: Building) => b.kind === 'canopy' && !b.interiorId, hosts = s.buildings.some((b) => !bare(b)) ? s.buildings.filter((b) => !bare(b)) : s.buildings;
  const old = s.buildings.flatMap((b) => s.old(b).filter((e) => e?.at).map((e) => ({ e, b })));
  const byId = new Map(s.buildings.map((b) => [b.id, b]));
  const mine = s.doors.map((d) => {
    const three = d.at.length >= 3, at: XZ = [ox + d.at[0], oz + (d.at as number[])[three ? 2 : 1]];
    const y = three ? oy + d.at[1] : undefined;
    if (d.building && !byId.has(d.building)) s.say(`door names building ${d.building}, which is not one of the hero's`);
    return { d, at, y, seek: (d.replaces && num(d.replaces[0]) && num(d.replaces[1]) ? [ox + d.replaces[0], oz + d.replaces[1]] : at) as XZ, home: d.building ? byId.get(d.building) : undefined };
  });
  const pairs = mine.flatMap((m, i) => old.map((o, j) => ({ i, j, d: gap(m.seek, o.e.at) }))).filter((p) => p.d < MATCH && (mine[p.i].home ? mine[p.i].home === old[p.j].b : hosts.includes(old[p.j].b))).sort((p, q) => p.d - q.d);
  const took = new Map<number, number>(), taken = new Set<number>();
  for (const p of pairs) if (!took.has(p.i) && !taken.has(p.j)) { took.set(p.i, p.j); taken.add(p.j); }

  const fit = (list: Door[]) => (s.fit && list.length ? s.fit(list) : list);
  const added = new Map<string, Door[]>(), push = (id: string, e: Door) => { let l = added.get(id); if (!l) added.set(id, (l = [])); l.push(e); return l; };
  const led = new Map<string, Door>();
  mine.forEach((m, i) => {
    const o = took.has(i) ? old[took.get(i)!] : undefined;
    let b = m.home ?? o?.b, wall = b && wallNear(b, m.at);
    if (!b) for (const q of hosts) { const w = wallNear(q, m.at); if (!wall || w.d < wall.d) { b = q; wall = w; } }
    const yaw = num(m.d.yaw) ? m.d.yaw : o && num(o.e.yaw) ? o.e.yaw : wall!.yaw;
    let e: Door = { ...o?.e, at: m.at, yaw };
    delete e.inferred;
    for (const k of ['name', 'kind'] as const) if (typeof m.d[k] === 'string') e[k] = m.d[k];
    for (const k of ['width', 'height'] as const) if (num(m.d[k]) && m.d[k]! > 0) e[k] = m.d[k];
    if (m.y !== undefined) {
      if (Math.abs(m.y - s.terrain(...m.at)) > 0.5) e.doorY = Math.round(m.y * 100) / 100; else delete e.doorY;
    } else {
      if (s.fit) delete e.doorY;
      e = fit([e])[0] ?? e;
      e = { ...e };
    }
    if (m.d.main === true && !led.has(b!.id)) led.set(b!.id, e);
    push(b!.id, e);
  });
  for (const b of s.buildings) {
    const stray = s.doors.length > 0 && !hosts.includes(b), rest = old.filter((o, j) => o.b === b && !taken.has(j)).map((o) => o.e);
    const kept = rest.filter((e) => !stray && (!s.replace || !s.doors.length || PASSAGE.test(e.name ?? '')));
    const fitted = kept.map((e) => {
      if (!s.fit) return e;
      const { doorY: _y, ...plain } = e;
      return fit([plain])[0];
    });
    const list = [...(added.get(b.id) ?? []), ...fitted];
    if (!list.length) {
      const left = stray ? [] : rest;
      if (left.length) s.say(`replaceDoors left ${b.id} without a door; its old ones stay`);
      out.set(b.id, fit(left));
      continue;
    }
    const lead = led.get(b.id) ?? list.find((e) => e.main) ?? list.find((e) => !PASSAGE.test(e.name ?? ''));
    out.set(b.id, list.map((e) => (!!e.main === (e === lead) ? e : { ...e, main: e === lead })));
  }
  return out;
}

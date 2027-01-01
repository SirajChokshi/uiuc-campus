import type { Entrance, XZ } from '../../core/data.ts';
import type { Kit } from './kit.ts';
import { buildModel, place, type Placement } from './site.ts';

type Terrain = (x: number, z: number) => number;
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const evidence = (e: Entrance) => (e.inferred ? (e.name ? 1 : 0) : e.name ? 2 : e.treatment || e.width || e.height || e.door ? 1 : 0);

function print(k: Kit): number {
  let h = (k.buf.idx.length * 31 + k.col.idx.length * 17 + k.signs.length) | 0;
  const add = (a: ArrayLike<number>) => { for (let i = 0; i < a.length; i++) h = (h + Math.imul(Math.round(a[i] * 100), 0x9e3779b1 + (i % 3) * 2)) | 0; };
  add(k.buf.pos); add(k.col.pos);
  for (const l of k.lamps) add(l.p);
  return h;
}

export function strays(pl: Placement, terrain: Terrain): XZ[] {
  const { site, args: a } = pl, m = site.model;
  if (!site.surveyed || m.site || m.ownDoors || !m.doors?.length || a.building?.provenance?.overridden?.some((f) => f.startsWith('entrances'))) return [];
  const list = a.entrances.filter((e) => e?.at && !pl.ghost(e.at) && !/ramp/i.test(e.kind ?? ''));
  if (list.every((e) => evidence(e) === 2)) return [];

  const pairs: { e: Entrance; i: number; cost: number }[] = [];
  m.doors.forEach((d, i) => {
    const w = pl.toWorld(d.at);
    for (const e of list) {
      const dist = gap(e.at, w)
      const depth = Number.isFinite(e.yaw) ? Math.abs((e.at[0] - w[0]) * Math.sin(e.yaw) + (e.at[1] - w[1]) * Math.cos(e.yaw)) : 0;
      const aside = Math.sqrt(Math.max(0, dist * dist - depth * depth)) - Math.max(0, (e.width ?? 2) - 2) / 2;
      if (aside < 4 && depth < 8) pairs.push({ e, i, cost: dist - 3 * evidence(e) });
    }
  });
  pairs.sort((p, q) => p.cost - q.cost);
  const held = new Set<Entrance>(), used = new Set<number>();
  for (const p of pairs) if (!held.has(p.e) && !used.has(p.i)) { held.add(p.e); used.add(p.i); }

  const sure = list.filter((e) => evidence(e) === 2);
  const doubt = new Set(list.filter((e) => !held.has(e) && (evidence(e) === 0 || (evidence(e) === 1 && sure.some((q) => gap(q.at, e.at) < 6)))));
  const lead = list.length > 1 && site.doors.find((d) => d.main)?.raw;
  if (lead) for (const e of doubt) if (gap(e.at, pl.toWorld(lead)) < 0.05) doubt.delete(e);
  if (!doubt.size) return [];

  const all = [...doubt];
  const trial = (on: (e: Entrance) => boolean) => {
    const q = place(m, a.poly, a.at, a.baseY, a.entrances, terrain, a.building, a.props), ds = q.site.doors;
    const off = all.filter((e) => !on(e));
    for (let i = ds.length - 1; i >= 0; i--) { const raw = ds[i].raw; if (raw && off.some((e) => gap(e.at, q.toWorld(raw)) < 0.05)) ds.splice(i, 1); }
    return print(buildModel(q, 1));
  };
  const base = trial(() => false);
  if (all.length > 1 && trial(() => true) === base) return all.map((e) => e.at);
  return all.filter((e) => trial((q) => q === e) === base).map((e) => e.at);
}

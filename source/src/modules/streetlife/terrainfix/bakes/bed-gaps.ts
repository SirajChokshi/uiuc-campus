import type { Building, XZ } from '../../../../core/data.ts';
import { groundsOf } from '../../../../core/building-grounds.ts';
import type { PlantSpot } from '../../../nature/api.ts';
import { specOf } from '../../catalog.ts';
import { overlap, rect, type Rect } from '../../geom.ts';
import type { Item } from '../../layout.ts';
import type { Env } from '../../site.ts';

export interface Planting {
  readonly beds: readonly PlantSpot[];
  open(beds: readonly PlantSpot[]): void;
}

export interface Wall { at: XZ; dir: XZ; normal: XZ; length: number; yaw: number; yard?: boolean; use: readonly { kind: string; s0: number; s1: number }[] }
export interface Stand { f: Wall; it: Item; s0: number; s1: number; o1: number }
interface Gap { f: Wall; on: Item[]; s0: number; s1: number; o1: number; soil: number }

const SIDE = 0.3, FRONT = 0.9;
const SPREAD = 1.3, INSET = 0.35;
const SOFT = /grass|dirt|mulch|gravel/;

const along = (f: Wall, s: number, o: number): XZ => [f.at[0] + f.dir[0] * s + f.normal[0] * o, f.at[1] + f.dir[1] * s + f.normal[1] * o];
const span = (f: Wall, s0: number, s1: number, o0: number, o1: number) => rect(...along(f, (s0 + s1) / 2, (o0 + o1) / 2), f.yaw, s1 - s0, o1 - o0);
const footOf = (p: PlantSpot) => rect(p.x, p.z, p.yaw, p.sx, p.sz);
function extent(f: Wall, r: Rect) {
  const dx = r.x - f.at[0], dz = r.z - f.at[1], s = dx * f.dir[0] + dz * f.dir[1], o = dx * f.normal[0] + dz * f.normal[1];
  const c = Math.abs(r.ux * f.dir[0] + r.uz * f.dir[1]), k = Math.abs(r.uz * f.dir[0] - r.ux * f.dir[1]);
  const hs = r.hw * c + r.hd * k, ho = r.hw * k + r.hd * c;
  return { s0: s - hs, s1: s + hs, o0: o - ho, o1: o + ho };
}

export function openBeds(b: Building, stands: readonly Stand[], env: Env, tops: (at: XZ, yaw: number, hw: number, hd: number) => number[]) {
  if (!stands.length || !env.planting) return;
  const cleared = groundsOf(env.data);
  const kept = stands.filter((q) => q.it.kind !== 'cone' && !(cleared?.clearings.length && cleared.clears(q.it.kind, q.it.x, q.it.z, q.it.host)));
  if (!kept.length) return;
  const P = env.planting(b);
  if (!P.beds.length) return;
  const beds = P.beds.map((p) => ({ p, r: footOf(p) })), opened = new Set<PlantSpot>(), here = kept.filter((q) => !q.f.yard);
  for (const q of kept) if (q.f.yard) {
    const a = q.it.apron, r = a ? rect(a.x, a.z, a.yaw, a.w, a.d) : span(q.f, q.s0, q.s1, -0.3, q.o1);
    for (const e of beds) if (overlap(r, e.r, 0.1)) opened.add(e.p);
  }

  const gaps: Gap[] = [];
  for (const q of here) {
    const { f, it } = q, a = it.apron, was = a && extent(f, rect(a.x, a.z, a.yaw, a.w, a.d));
    const g: Gap = { f, on: [it], s0: q.s0 - SIDE, s1: q.s1 + SIDE, o1: q.o1 + FRONT, soil: specOf(it.kind).wall ? 0.2 : 0.45 };
    if (was) { g.s0 = Math.min(g.s0, was.s0); g.s1 = Math.max(g.s1, was.s1); g.o1 = Math.max(g.o1, was.o1); g.soil = a!.soil; }
    const need = span(f, g.s0, g.s1, 0, g.o1), hit = beds.filter((e) => Math.abs(e.r.x - need.x) < 12 && Math.abs(e.r.z - need.z) < 12 && overlap(need, e.r, -0.1));
    if (!hit.length) continue;
    let lo = Infinity, hi = -Infinity;
    for (const e of hit) {
      const x = extent(f, e.r);
      opened.add(e.p);
      lo = Math.min(lo, x.s0); hi = Math.max(hi, x.s1); g.o1 = Math.max(g.o1, Math.min(x.o1, 4.5));
    }
    g.s0 = Math.max(g.s0 - SPREAD, Math.min(g.s0, lo + INSET)); g.s1 = Math.min(g.s1 + SPREAD, Math.max(g.s1, hi - INSET));
    gaps.push(g);
  }

  const same = (a: Wall, c: Wall) => a === c || (a.at[0] === c.at[0] && a.at[1] === c.at[1] && a.yaw === c.yaw);
  const taken = new Set(gaps.flatMap((g) => g.on)), all: Gap[] = [...gaps];
  for (const q of here) {
    const a = q.it.apron;
    if (a && !taken.has(q.it)) { const x = extent(q.f, rect(a.x, a.z, a.yaw, a.w, a.d)); all.push({ f: q.f, on: [q.it], s0: x.s0, s1: x.s1, o1: x.o1, soil: a.soil }); }
  }
  const joined = new Set(gaps);
  for (let grew = true; grew;) {
    grew = false;
    for (const g of joined) for (const h of all) {
      if (g === h || !h.on.length || !g.on.length || !same(g.f, h.f) || h.s0 > g.s1 + 0.6 || g.s0 > h.s1 + 0.6) continue;
      g.on.push(...h.on); h.on = []; joined.delete(h);
      g.s0 = Math.min(g.s0, h.s0); g.s1 = Math.max(g.s1, h.s1); g.o1 = Math.max(g.o1, h.o1); g.soil = Math.max(g.soil, h.soil);
      grew = true;
    }
  }

  for (const g of joined) {
    const f = g.f, mine = here.filter((q) => same(q.f, f) && (g.on.includes(q.it) || (q.s1 > g.s0 && q.s0 < g.s1)));
    const k0 = Math.min(...mine.map((q) => q.s0)), k1 = Math.max(...mine.map((q) => q.s1)), deep = Math.max(...mine.map((q) => q.o1));
    let s0 = Math.max(0.1, g.s0), s1 = Math.min(f.length - 0.1, g.s1);
    for (const u of f.use) {
      if (u.kind !== 'door' && u.kind !== 'bay') continue;
      if (u.s1 <= k0) s0 = Math.max(s0, u.s1); else if (u.s0 >= k1) s1 = Math.min(s1, u.s0);
    }
    let o1 = g.o1;
    for (let o = deep + 0.25; o < g.o1; o += 0.25) {
      if ([s0 + 0.1, (s0 + s1) / 2, s1 - 0.1].some((s) => { const [x, z] = along(f, s, o); return !SOFT.test(env.surfaceAt(x, z)) || !!env.geo.buildingAt(x, z); })) { o1 = o; break; }
    }
    const pad = span(f, s0, s1, 0, o1);
    for (const e of beds) if (!opened.has(e.p) && overlap(pad, e.r, -0.1)) opened.add(e.p);

    const [x, z] = along(f, (s0 + s1) / 2, o1 / 2), hw = (s1 - s0) / 2, hd = o1 / 2, t = tops([x, z], f.yaw, hw, hd);
    const c = Math.cos(f.yaw), n = Math.sin(f.yaw);
    for (const { it } of mine) {
      it.apron = undefined;
      if (specOf(it.kind).wall) continue;
      const u = ((it.x - x) * c - (it.z - z) * n) / hw / 2 + 0.5, w = ((it.x - x) * n + (it.z - z) * c) / hd / 2 + 0.5;
      it.y = (t[0] * (1 - u) + t[1] * u) * (1 - w) + (t[3] * (1 - u) + t[2] * u) * w;
    }
    const reach = (it: Item) => specOf(it.kind).reach ?? 1, lead = mine.map((q) => q.it).reduce((p, q) => (reach(q) > reach(p) ? q : p));
    lead.apron = { x, z, yaw: f.yaw, w: hw * 2, d: hd * 2, tops: t.map((y) => y - lead.y), soil: g.soil };
  }
  if (opened.size) P.open([...opened]);
}

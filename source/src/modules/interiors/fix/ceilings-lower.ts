import type { Building, Business, XZ } from '../../../core/data.ts';
import type { InteriorLayout } from '../api.ts';
import type { Item } from '../furnish.ts';
import { branded } from '../gen/brands.ts';
import { cappedFrom } from '../gen/shellfit-ceilings.ts';
import { polyArea } from '../geom.ts';
import { isCirculation, useOf } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import type { Finish, Stage } from '../looks/stage.ts';
import type { Cut, Door, Plan, PRoom, Wall } from '../plan.ts';
import { PLAIN, isEveryday, settingOf, usualHeight, type Setting, type Site } from './ceilings-table.ts';

const TALL = 5, TALL_DROP = 1.2, FROM = 3.5, LEAST_DROP = 0.5;
const DOORWAY = 2.1;

const lowered = new WeakMap<PRoom, number>();
export const loweredFrom = (r: PRoom) => lowered.get(r);

const along = (w: Wall, q: XZ) => (q[0] - w.a[0]) * w.dx + (q[1] - w.a[1]) * w.dz;
const cutOf = (d: Door) => { const t = along(d.wall, d.at); return d.wall.cuts.find((c) => Math.abs((c.t0 + c.t1) / 2 - t) < 0.05); };
const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const front = (A: PRoom, B: PRoom) => isCirculation(A.kind) !== isCirculation(B.kind) && !!(isCirculation(A.kind) ? B : A).src.tenant && A.src.tenant !== B.src.tenant;
const snap = (h: number) => Math.round(h * 20) / 20;

const NEEDS_HEIGHT = /skylight|balcony|mezzanine|stair|escalator|rotunda|seating_steps|tiered_seating|indoor_trees|curtain_wall|arches|pool|stained_glass|scoreboard/;
const FOLLOWS = /column|curtain|chandelier|glass_walls|windows_tall|brick_accent/;
const SLACK = 1.5, WIDE_SLACK = 2;

function wanted(S: Setting, p: Plan, r: PRoom): number | null {
  const sp = r.src.space;
  if (!sp) return r.look?.height ? null : usualHeight(S, p, r);
  if (sp.stair || (sp.spanLevels ?? 1) > 1 || (sp.ceilingShape && !/^(flat|beams|exposed|joists|coffered)$/.test(sp.ceilingShape))) return null;
  const said = sp.look?.height && sp.look.height >= 2.3 ? sp.look.height : 0, feats = sp.features ?? [];
  const tallest = Math.max(0, ...feats.filter((g) => !FOLLOWS.test(g.feature) && g.on !== 'ceiling').map((g) => (g.size?.[2] ?? 0) + 0.1));
  const kept = said && said < r.h ? Math.max(2.5, said, tallest) : null;
  if (sp.ceilingShape === 'coffered' || feats.some((g) => NEEDS_HEIGHT.test(g.feature)) || !isEveryday(r)) return kept;
  const h = usualHeight(S, p, r);
  if (h === null) return kept;
  const over = said ? (PLAIN.has(r.kind) ? SLACK : WIDE_SLACK) : sp.shared || r.src.spaceOf || sp.derived ? 0.6 : 0.9;
  return Math.min(said || r.h, r.h) - h >= over ? Math.max(h, tallest) : kept;
}

function lower(s: Site, p: Plan) {
  const S = settingOf(s), linked = new Set(p.links.map((l) => l.room));
  const want = new Map<number, number>();
  for (const r of p.rooms) {
    const src = r.src;
    if (r.h < FROM - 0.01 || (r.faces && !src.space?.look?.height) || src.home || src.furniture?.length || r.kind === 'reserved') continue;
    const recorded = !!src.space?.look?.height;
    if (r.h !== p.height && r.h !== src.space?.look?.height && !(src.unit && (r.kind === 'bedroom' || r.kind === 'bathroom'))) continue;
    const tall = r.h >= TALL - 0.01, drop = tall && !recorded ? TALL_DROP : LEAST_DROP;
    if (!tall && !isEveryday(r) && !recorded) continue;
    let h = wanted(S, p, r);
    if (h === null) continue;
    for (const d of r.doors) {
      if (d.kind === 'exit') h = Math.max(h, 2.6);
      else if (d.kind === 'door') h = Math.max(h, 2.5);
      const o = p.rooms[across(d, r.i)];
      if (d.kind === 'open' && o && front(r, o)) h = Math.max(h, 3);
    }
    if (linked.has(r.i)) h = Math.max(h, 2.9);
    if (r.kind === 'corridor' && !src.unit && r.area >= 40 && !recorded) h = Math.max(h, 3);
    if (h > r.h - drop + 1e-6) continue;
    if (r.faces) {
      const st = p.rooms[r.faces.room];
      if (st.src.kind !== 'stage' || st.area > 60 || st.src.space || st.faces?.room !== r.i || r.kind === 'theater') continue;
      want.set(st.i, snap(h));
    }
    want.set(r.i, snap(h));
  }
  if (!want.size) return;

  const opens = p.doors.filter((d) => d.kind === 'open' && d.b >= 0), wide = (d: Door) => d.w >= 3 || d.w >= d.wall.len * 0.6;
  const served = (A: PRoom, B: PRoom) => A.kind === 'counter' || B.kind === 'counter';
  const kin = (A: PRoom, B: PRoom) => (!!A.src.unit && A.src.unit === B.src.unit) || (!!branded(A) && branded(A)!.owner === branded(B)?.owner);
  for (let more = true; more;) {
    more = false;
    for (const d of opens) {
      if (want.has(d.a) === want.has(d.b)) continue;
      const r = p.rooms[want.has(d.a) ? d.a : d.b], o = p.rooms[across(d, r.i)];
      const passage = isCirculation(r.kind) && isCirculation(o.kind) && (r.kind !== 'corridor' || r.area < 60 || d.w >= 12);
      if (passage || (served(r, o) && wide(d)) || kin(r, o) || r.faces?.door === d || d.w >= 10) { want.delete(r.i); more = true; }
    }
  }
  if (!want.size) return;
  const group = p.rooms.map((r) => r.i), find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i])));
  for (const d of opens) {
    if (!want.has(d.a)) continue;
    const A = p.rooms[d.a], B = p.rooms[d.b];
    if (wide(d) || (isCirculation(A.kind) && isCirculation(B.kind)) || A.kind === B.kind || served(A, B) || kin(A, B)) group[find(d.a)] = find(d.b);
  }
  const shared = new Map<number, number>();
  for (const [i, h] of want) shared.set(find(i), Math.max(shared.get(find(i)) ?? 0, h));
  for (const i of want.keys()) {
    const r = p.rooms[i];
    lowered.set(r, r.h);
    r.h = shared.get(find(i))!;
  }
  fitOpenings(p);
}

function topFor(p: Plan, w: Wall, c: Cut, lid: number) {
  if (c.kind === 'window') {
    const banded = branded(p.rooms[Math.max(w.left, w.right)])?.brand.band !== undefined;
    return Math.min(c.y1, banded ? lid - Math.min(0.5, Math.max(0.25, lid * 0.1)) - 0.36 : lid - 0.3);
  }
  if (c.kind === 'exit') return Math.min(c.y1, Math.max(DOORWAY, Math.min(2.4, lid - 0.35)));
  if (c.kind !== 'open') return Math.min(c.y1, Math.max(DOORWAY, Math.min(lid > 3.4 ? 2.5 : 2.2, lid - 0.3)));
  const A = p.rooms[w.left], B = p.rooms[w.right], wide = c.t1 - c.t0;
  if (!A || !B) return Math.min(c.y1, lid);
  if (front(A, B)) return Math.min(c.y1, Math.max(2.3, lid - 0.45));
  if (A.h !== B.h) return Math.min(c.y1, wide > 4 ? lid : Math.max(2.4, lid - 0.3));
  return Math.min(c.y1, wide > 4 ? lid : Math.min(lid, 2.7));
}

function fitOpenings(p: Plan) {
  const gone = new Set<Door>();
  for (const w of p.walls) {
    if (!w.cuts.length) continue;
    const A = p.rooms[w.left], B = p.rooms[w.right];
    if (!(A && lowered.has(A)) && !(B && lowered.has(B))) continue;
    const lid = Math.min(A?.h ?? Infinity, B?.h ?? Infinity), R = A ?? B;
    for (const c of w.cuts.slice()) {
      const top = topFor(p, w, c, lid);
      if (top >= c.y1 - 1e-3) continue;
      const list = c.kind === 'window' ? R.windows : R.doors, d = list.find((q) => q.wall === w && cutOf(q) === c);
      if (c.kind === 'window' && top - c.y0 < 0.6) {
        w.cuts.splice(w.cuts.indexOf(c), 1);
        if (d) gone.add(d);
        continue;
      }
      c.y1 = top;
      if (d) d.h = c.y1 - c.y0;
    }
  }
  if (!gone.size) return;
  p.windows = p.windows.filter((d) => !gone.has(d));
  for (const r of p.rooms) if (r.windows.some((d) => gone.has(d))) r.windows = r.windows.filter((d) => !gone.has(d));
}

export function lowerCeilings(p: Plan, b: Building, L: InteriorLayout, tenants: Business[] = []) {
  if (p.height < FROM - 0.01 && !p.rooms.some((r) => r.h >= FROM && r.src.unit)) return;
  try { lower({ b, L, use: useOf(b, tenants, polyArea(footprintOf(b))) }, p); } catch (err) { console.warn('[interiors] ceilings', err); }
}

export function underCeilings(p: Plan, items: Item[]): Item[] {
  if (!p.rooms.some((r) => (lowered.has(r) || cappedFrom(r) !== undefined))) return items;
  return items.filter((it) => {
    const r = p.rooms[it.room];
    if (!r || !(lowered.has(r) || cappedFrom(r) !== undefined) || it.y + it.h <= r.h + 0.01) return true;
    if (/column|pillar|pier/.test(it.kind) && !it.model) { it.h = r.h - it.y; return true; }
    if (it.y > 0.3 && !it.solid) { it.y = Math.max(0.3, r.h - it.h - 0.05); return it.y + it.h <= r.h + 0.01; }
    if (!it.model && !it.parts && r.h - it.y > 1) { it.h = r.h - it.y - 0.05; return true; }
    return it.y + it.h <= r.h + 0.1;
  });
}

export function finishedCeiling(r: PRoom, fin: Finish, finishFor: Stage['finishFor']): Finish {
  if (!lowered.has(r) || fin.ceil !== 'open' || r.h > 3.4 || r.look?.ceiling || r.src.space) return fin;
  const plain = !!r.src.unit || ['bedroom', 'bathroom', 'living', 'dining_room', 'apartment', 'hall', 'dorm'].includes(r.kind);
  const next = finishFor(r, { ...fin.look, ceiling: plain ? 'drywall' : 'acoustic_tile' });
  return { ...fin, ceil: next.ceil, roof: next.roof, rc: next.rc, deep: next.deep, lamp: next.lamp };
}



import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { cleanPoly, edgeDist, inPoly, inRect, nearestEdge, polyArea, rPoly, rectOf, type Grid } from '../geom.ts';
import { normKind } from '../kinds.ts';
import { Partition } from '../partition.ts';
import { clearHeight, entryFloor, groundFloor } from '../plan.ts';
import { containIn } from './contain.ts';
import type { Body } from './contain-shell.ts';
import type { Geo } from '../../../core/geo.ts';
import { envelopeOf, coverOf, type Cover, type Outside } from './overhang-shells.ts';
import { HEADROOM, ceilingUnder, clearOver, nearRoofs, outdoors, roofOver, type Roofs } from './shellfit-ceilings.ts';
import { growHalls } from './shellfit-grow.ts';
import type { Envelope } from './shellfit-envelope.ts';

const AIRY = /stadium|arena|parking|canopy|skybridge/;
const HOLE = 6, ISLAND = 12;
const TRUST = 0.6;
const GIVE = 0.3, PRESS = 0.6, SIDE = 8;
const WHOLE = 0.6, TALLER = 0.15;

const solid = (r: InteriorRoom) => r.kind !== 'void';
const indoors = (r: InteriorRoom) => solid(r) && !outdoors(r);

export const fittable = (L: InteriorLayout, b: Building) => L.provenance?.status !== 'fixture'
  && !AIRY.test(`${b.kind} ${L.kind ?? ''}`) && !L.floors.some((f) => f.rooms.some((r) => r.home || r.kind === 'reserved'));

export async function fitShell(ctx: Outside & { geo?: Geo }, b: Building, L: InteriorLayout, ents: Entrance[], generated: boolean, skip: boolean) {
  if (skip || !fittable(L, b)) return;
  try {
    const E = await envelopeOf(ctx, b);
    if (!E) return;
    const cover = await coverOf(ctx, b), box = rectOf(b.polygon[0]), cx = (box.x0 + box.x1) / 2, cz = (box.z0 + box.z1) / 2;
    const others = (ctx.geo?.buildingsNear(cx, cz, Math.hypot(box.x1 - box.x0, box.z1 - box.z0) / 2 + 20) ?? []).filter((o) => o.id !== b.id && o.polygon?.[0]?.length).map((o) => o.polygon);
    const floors = L.floors, saved = floors.map((f) => ({ f, was: { ...f }, rooms: f.rooms.map((r) => [r, r.polygon, r.furniture] as const) }));
    const undo = () => {
      L.floors = floors;
      for (const { f, was, rooms } of saved) {
        Object.assign(f, was);
        for (const [r, polygon, furniture] of rooms) { r.polygon = polygon; if (furniture) r.furniture = furniture; }
      }
    };
    try { if (!fitIn(L, b, ents, generated, E, cover, others)) undo(); } catch (err) { undo(); throw err; }
  } catch (err) { console.warn(`[interiors] could not fit ${b.id} inside its exterior`, err); }
}


function groups(g: Grid, mask: Uint8Array, v: number) {
  const seen = new Uint8Array(g.n), out: { cells: number[]; edge: boolean }[] = [];
  for (let s = 0; s < g.n; s++) {
    if (seen[s] || mask[s] !== v) continue;
    const cells = [s];
    let edge = false;
    seen[s] = 1;
    for (let h = 0; h < cells.length; h++) {
      const k = cells[h], i = k % g.w, j = (k / g.w) | 0;
      if (!i || !j || i === g.w - 1 || j === g.h - 1) edge = true;
      for (const m of [i ? k - 1 : -1, i < g.w - 1 ? k + 1 : -1, j ? k - g.w : -1, j < g.h - 1 ? k + g.w : -1]) if (m >= 0 && !seen[m] && mask[m] === v) { seen[m] = 1; cells.push(m); }
    }
    out.push({ cells, edge });
  }
  return out;
}

function coverMask(E: Envelope, y: number) {
  const g = E.grid, A = g.cell * g.cell, m = Uint8Array.from(E.top, (t) => (t >= y + HEADROOM ? 1 : 0));
  for (const q of groups(g, m, 0)) if (!q.edge && q.cells.length * A < HOLE) for (const k of q.cells) m[k] = 1;
  for (const q of groups(g, m, 1)) if (!q.edge && q.cells.length * A < ISLAND) for (const k of q.cells) m[k] = 0;
  return m;
}

function cellsOf(E: Envelope, rooms: InteriorRoom[]) {
  const m = new Uint8Array(E.grid.n);
  for (const r of rooms) E.grid.fill(E.frame.polyToLocal(r.polygon), (k) => (m[k] = 1));
  return m;
}

function partLowEnds(R: Roofs, f: InteriorFloor, h: number) {
  const { E } = R, g = E.grid, F = E.frame, A = g.cell * g.cell, added: InteriorRoom[] = [], ways: InteriorOpening[] = [];
  const X = (i: number) => g.x0 + i * g.cell, Z = (j: number) => g.z0 + j * g.cell;
  for (const r of f.rooms) {
    if (!indoors(r) || r.unit || r.polygon.length > 1 || polyArea(r.polygon) < 80) continue;
    const tall = Math.max(h, r.space?.look?.height ?? 0);
    if (tall < 6) continue;
    const clear = clearOver(R, r.polygon, f.y), mid = clear[clear.length >> 1];
    if (!clear.length || mid < 6) continue;
    const want = Math.min(tall, mid) * PRESS, low = clear.filter((c) => c < want).length;
    if (!low || low > clear.length * GIVE || ceilingUnder(R, clear, tall) >= want) continue;
    let poly = F.polyToLocal(r.polygon);
    const box = rectOf(poly[0]), m = new Uint8Array(g.n);
    g.fill(poly, (k) => { if (R.near[k] - f.y < want) m[k] = 1; });
    for (const { cells } of groups(g, m, 1)) {
      if (cells.length * A < SIDE) continue;
      const is = cells.map((k) => k % g.w), js = cells.map((k) => (k / g.w) | 0);
      const i0 = Math.min(...is), i1 = Math.max(...is) + 1, j0 = Math.min(...js), j1 = Math.max(...js) + 1;
      if (Math.min(i1 - i0, j1 - j0) * g.cell < 2 || cells.length < (i1 - i0) * (j1 - j0) * 0.6) continue;
      const snap = (v: number, wall: number) => (Math.abs(v - wall) < 1 ? wall : v);
      const cut = { x0: snap(X(i0), box.x0), x1: snap(X(i1), box.x1), z0: snap(Z(j0), box.z0), z1: snap(Z(j1), box.z1) };
      const P = new Partition(poly, [cut.x0, cut.x1], [cut.z0, cut.z1]);
      const parts = P.merge(P.pieces.map((c) => (inRect(cut, c.cx, c.cz) ? 1 : 0)));
      const rest = parts.get(0) ?? [], side = parts.get(1) ?? [];
      if (rest.length !== 1 || side.length !== 1 || rest[0].length > 1) continue;
      const main = cleanPoly(rest[0], 0.01), end = cleanPoly(side[0], 0.01);
      if (!main || !end) continue;
      const at = seam(end, main);
      if (!at) continue;
      let id = `${r.id}.low`;
      while ([...f.rooms, ...added].some((q) => q.id === id)) id += '_';
      added.push({ id, kind: 'vestibule', polygon: F.polyToWorld(end), ...(r.tenant && { tenant: r.tenant }) });
      ways.push({ at: F.toWorld(at.x, at.z), yaw: yawFromDir(at.nx, at.nz), width: at.w, kind: 'open', between: [r.id, id] });
      poly = main;
    }
    if (added.length && ways.at(-1)?.between?.[0] === r.id) {
      r.polygon = F.polyToWorld(poly);
      if (Array.isArray(r.furniture)) r.furniture = r.furniture.filter((it) => !it?.at || inPoly(r.polygon, it.at[0], it.at[1]));
    }
  }
  if (!added.length) return;
  const moved = (o: InteriorOpening): InteriorOpening => {
    const side = o.between && added.find((q) => o.between!.includes(q.id.replace(/\.low_*$/, '')) && edgeDist(q.polygon, o.at[0], o.at[1]) < 0.3);
    const host = side && f.rooms.find((q) => q.id === side.id.replace(/\.low_*$/, ''));
    return side && host && edgeDist(host.polygon, o.at[0], o.at[1]) > 0.5 ? { ...o, between: o.between!.map((id) => (id === host.id ? side.id : id)) } : o;
  };
  f.rooms = [...f.rooms, ...added];
  f.openings = [...f.openings.map(moved), ...ways];
}

function seam(a: Polygon, b: Polygon) {
  let best: { x: number; z: number; nx: number; nz: number; w: number } | null = null, most = 1.5;
  const ring = a[0];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len <= most) continue;
    const x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2, e = nearestEdge(b, x, z);
    if (e.d > 0.05) continue;
    most = len;
    best = { x, z, nx: e.nx, nz: e.nz, w: Math.min(len - 0.4, 6) };
  }
  return best;
}

function bodies({ E }: Roofs, L: InteriorLayout, gi: number): Body[] {
  const g = E.grid, poly = E.frame.polyToWorld(rPoly({ x0: g.x0, z0: g.z0, x1: g.x0 + g.w * g.cell, z1: g.z0 + g.h * g.cell })), box = rectOf(poly[0]);
  const out: Body[] = [];
  for (let i = gi; i < L.floors.length; i++) {
    const f = L.floors[i], top = f.y + HEADROOM + 0.01, mask = coverMask(E, f.y);
    out.push({ poly, box, eave: -Infinity, peak: top, roof: (x, z) => { const k = g.idx(...E.frame.toLocal(x, z)); return k >= 0 && mask[k] ? top : -Infinity; } });
  }
  return out;
}


type Link = NonNullable<InteriorFloor['links']>[number];
const holds = (r: InteriorRoom, [x, z]: XZ) => solid(r) && inPoly(r.polygon, x, z);
const away = (r: InteriorRoom, at: XZ) => (holds(r, at) ? 0 : edgeDist(r.polygon, at[0], at[1]));

function keepLinks(L: InteriorLayout) {
  const core = (r: InteriorRoom) => /^(stairs|elevator)$/.test(normKind(r.kind, L.kind));
  const noted = L.floors.map((f) => (f.links ?? []).map((l) => ({ l, r: f.rooms.find((r) => core(r) && away(r, l.at) < 1.5) })));
  return () => L.floors.forEach((f, i) => {
    const up = L.floors[i + 1];
    if (!up || !f.links?.length) return;
    const back: Link[] = [];
    for (const { l, r } of noted[i]) {
      if (!r || !f.rooms.includes(r) || f.links.some((q) => Math.hypot(q.at[0] - l.at[0], q.at[1] - l.at[1]) < 1)) continue;
      const e = nearestEdge(r.polygon, l.at[0], l.at[1]), at: XZ = [e.x + e.nx, e.z + e.nz];
      if (holds(r, at) && up.rooms.some((q) => holds(q, at))) back.push({ ...l, at });
    }
    if (back.length) f.links = [...f.links, ...back];
  });
}


export function fitIn(L: InteriorLayout, b: Building, ents: Entrance[], generated: boolean, E: Envelope, cover: Cover | null = null, others: Polygon[] = []) {
  if (!L.floors.length) return true;
  const g = groundFloor(L), gi = L.floors.indexOf(g);
  if (g.basement || g.level < 0 || g.under?.length) return true;
  const mine = cellsOf(E, g.rooms.filter(indoors));
  let all = 0, held = 0;
  for (let k = 0; k < mine.length; k++) if (mine[k]) { all++; if (E.top[k] >= g.y + HEADROOM) held++; }
  if (!all || held < all * TRUST) return true;

  const R: Roofs = { E, near: nearRoofs(E) };
  const doors = ents.map((e) => (generated ? g : entryFloor(L, ents, e, b.entrances)));
  for (let i = gi; i < L.floors.length; i++) partLowEnds(R, L.floors[i], clearHeight(L, i, generated));
  const restore = keepLinks(L);
  containIn(L, b, ents, generated, bodies(R, L, gi), false);
  restore();
  if (!generated && ents.some((e, i) => entryFloor(L, ents, e, b.entrances) !== doors[i])) return false;
  growHalls(R, L, b, ents, generated, cover, others);

  for (let i = gi; i < L.floors.length; i++) {
    const f = L.floors[i], h = clearHeight(L, i, generated);
    const caps = f.rooms.filter(indoors).map((r) => ({ a: polyArea(r.polygon), h: ceilingUnder(R, clearOver(R, r.polygon, f.y), h) })).sort((p, q) => q.h - p.h);
    const total = caps.reduce((s, c) => s + c.a, 0);
    let seen = 0;
    const usual = caps.find((c) => (seen += c.a) >= total * (1 - WHOLE))?.h ?? h;
    if (usual < h && caps.reduce((s, c) => s + (c.h > usual + 1.5 ? c.a : 0), 0) < total * TALLER) {
      const next = L.floors[i + 1];
      f.height = next && Math.abs(next.y - f.y - usual) < 0.06 ? usual - 0.1 : usual;
    }
    roofOver(f, R);
  }
  return true;
}

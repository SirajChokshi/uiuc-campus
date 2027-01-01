

import type { Bounds, Building, Entrance, Facade, Polygon, Prop, Road, XZ } from '../../../core/data.ts';
import { boundsOf, inPolygon, isDrivable, ringArea, yawForward, type Geo } from '../../../core/geo.ts';
import { hardGrounds, quadsOutline } from '../../../core/hard-ground.ts';
import { cover, inPiece, meet, outside, piece, union, type Piece } from '../carve.ts';
import { absent, type Columns } from '../fields.ts';
import { SURF, at, pt2, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import { compass, inMass, isOpen, type City, type Mass, type Model } from '../model.ts';
import { edgesOf, type Edge } from '../poly.ts';
import { owned } from '../sites/_owned.ts';
import { features, material, num } from '../style.ts';

export interface TuckUnder { mi: number;   more: number[]; top: number; floor: number; pieces: Piece[]; posts: XZ[]; postSurf: Surf; len: number }

const DEPTH = 6, LEAST = 4.8, STEP = 0.5, JOG = 2.6, LIP = 4, WIDEST = 32, REACH = 6;
const LAP = 0.4;
const SPLIT = 8;
const PAVING: Surf = { s: SURF.concrete, c: 0x55575a };
const STANDS = /^(tree|lamp|utility_pole|bench|bike_rack|fence|wall|hedge|shrub|planter|dumpster|recycling|trash_can|picnic_table|bollard|hydrant|mailbox|statue|fountain|shelter)$/;
const CONC: Surf = { s: SURF.concrete, c: 0xa8a49b };
const HAND = /^(openings|columns|entrances|parts|panels|facade$|facade\.(features|ground)|facade\.sides\.\w+(\.(features|ground)|$))/;
const MINOR = /chimney|smokestack|silo|spire|cupola|penthouse|_tower|turret/;

const arr = <T>(v: T[] | undefined): T[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const posts = (f: Partial<Facade> | undefined) => !!f?.features && features(f.features).has('pilotis');
const isRow = (c: Columns) => c.kind === 'pilotis' && Number.isFinite(c.yaw) && !c.at && c.part === undefined && (c.height ?? 2.8) <= 3.6 && (c.count ?? 3) >= 3;
const along = (e: Edge, p: XZ) => (p[0] - e.a[0]) * e.tx + (p[1] - e.a[1]) * e.tz;
const ahead = (e: Edge, p: XZ) => (p[0] - e.a[0]) * e.nx + (p[1] - e.a[1]) * e.nz;
const facing = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
const vehicle = (e: Entrance) => e.door === 'overhead' || (!e.door && /garage|loading|vehicle/.test(`${e.kind ?? ''} ${e.treatment ?? ''}`));

function bare(g: Partial<Facade> | undefined) {
  if (!g || (g.floors ?? 1) > 1) return false;
  if (g.windowStyle === 'none') return true;
  return g.windowStyle === 'sparse' && ((g.glazing ?? 0) <= 0.1 || (g.windowWidth ?? 0) >= 3);
}

function mayTuck(b: Building) {
  if (b.kind !== 'residential' || !((b.levels ?? 0) >= 3) || !b.facade || b.openings?.length || b.landmark) return false;
  const f = b.facade, rows = arr(b.columns);
  if (!posts(f) && !rows.some(isRow) && !Object.values(f.sides ?? {}).some(posts)) return false;
  const decks = (b as { parkingDecks?: unknown[] }).parkingDecks;
  if (decks?.length || absent(b, 'columns') || owned(b.id) || b.curved) return false;
  if (b.provenance?.overridden?.some((k) => HAND.test(k))) return false;
  if (rows.some((c) => /portico|colonnade|pilotis/.test(c.kind ?? '') && !isRow(c))) return false;
  return f.ground?.windowStyle !== 'storefront' && !features(f.features).has('storefront');
}

const planned = new WeakMap<Building, TuckUnder[]>();
export interface Apron { owner: string; e: Edge; back: number; cols: { s: number; o0: number; o1: number }[] }
const aprons = new WeakMap<Piece, Apron>();
export const apronOf = (pieces: Piece[]): Apron | undefined => aprons.get(pieces[0]);

export function drawApron(buf: MeshBuf, pieces: Piece[], ground: (x: number, z: number) => number, lod: number) {
  const A = aprons.get(pieces[0]);
  if (!A || lod > 1) return;
  const { e, cols } = A;
  if (lod === 0 && hardGrounds.claim(A.owner)) {
    const q: number[] = [];
    for (let i = 1; i < cols.length; i++) { const p = cols[i - 1], c = cols[i]; q.push(...pt2(e, p.s, A.back), ...pt2(e, c.s, A.back), ...pt2(e, c.s, c.o1), ...pt2(e, p.s, p.o1)); }
    hardGrounds.add(quadsOutline(q));
  }
  const rows = Math.max(1, Math.ceil(Math.max(...cols.map((c) => c.o1 - c.o0)) / 2));
  const P = (i: number, j: number, dy = j === rows ? 0.03 : 0.06): P3 => {
    const c = cols[i], o = c.o0 + ((c.o1 - c.o0) * j) / rows;
    return at(e, c.s, ground(...pt2(e, c.s, o)) + dy, o);
  };
  buf.paint(PAVING);
  for (let i = 1; i < cols.length; i++) {
    for (let j = 0; j < rows; j++) buf.faceTo([P(i - 1, j), P(i, j), P(i, j + 1), P(i - 1, j + 1)], 0, 1, 0);
    buf.faceTo([P(i - 1, rows, -0.4), P(i, rows, -0.4), P(i, rows), P(i - 1, rows)], e.nx, 0, e.nz);
  }
  for (const [i, k] of [[0, -1], [cols.length - 1, 1]]) for (let j = 0; j < rows; j++) buf.faceTo([P(i, j, -0.4), P(i, j + 1, -0.4), P(i, j + 1), P(i, j)], e.tx * k, 0, e.tz * k);
}

interface Grounds { lots: { poly: Polygon; box: Bounds }[]; props: Prop[] }
const known = new WeakMap<Geo, Grounds>();
function groundsOf(geo: Geo): Grounds {
  let g = known.get(geo);
  if (!g) {
    const { areas, props } = geo.grounds ?? {};
    g = {
      lots: (areas ?? []).filter((a) => a?.kind === 'parking' && a.polygon?.[0]?.length > 2).map((a) => ({ poly: a.polygon, box: boundsOf(a.polygon[0]) })),
      props: (props ?? []).filter((p) => p && STANDS.test(p.kind) && (p.at || p.points?.length)),
    };
    known.set(geo, g);
  }
  return g;
}

export const tucksOf = (m: Model): TuckUnder[] => planned.get(m.b) ?? [];

const without = <T extends Partial<Facade>>(f: T): T => {
  const g = f.ground, stood = g?.windowStyle === 'sparse' && (g.windowWidth ?? 0) >= 3;
  if (!posts(f) && !stood) return f;
  const o = { ...f };
  if (posts(f)) o.features = f.features!.filter((k) => !features([k]).has('pilotis'));
  if (stood) o.ground = { ...g, windowStyle: 'none' };
  return o;
};
const cleared = <T extends Partial<Facade>>(f: T): T => {
  const o = without(f);
  return f.sides ? { ...o, sides: Object.fromEntries(Object.entries(f.sides).map(([k, s]) => [k, s && typeof s === 'object' ? without(s) : s])) } : o;
};

interface Bay { cut: TuckUnder; apron: Apron; score: number; dir: XZ }

export function planTucks(city: City, m: Model, ents: Entrance[], passed: () => boolean) {
  const b = m.b;
  if (planned.has(b) || !mayTuck(b) || m.site || m.shops.length || city.fronts(m.id).length || m.cover?.length) return;
  if (m.masses.some((q) => !q.grounded && q.area > 15) || passed()) return;
  const f = b.facade!, sides = Object.entries(f.sides ?? {}).flatMap(([k, o]) => { const d = compass(k); return d && o ? [{ d, o }] : []; });
  const groundOf = (d: XZ) => sides.find((s) => facing(s.d, d) > 0.72)?.o.ground ?? f.ground;
  const rows = arr(b.columns).filter(isRow);
  const main = ents.find((e) => e.main) ?? ents[0];
  const front: XZ = Number.isFinite(b.front) ? yawForward(b.front!) : main ? yawForward(main.yaw) : [0, 1];
  const [fx, fz] = front, round: XZ[] = [[fx, fz], [-fz, fx], [-fx, -fz], [fz, -fx]];

  let look: ReturnType<typeof survey> | undefined;
  const best = (d: XZ, row?: Columns) => (look ??= survey(city, m, ents))(d, row);
  const chosen: Bay[] = [];
  const add = (bay: Bay | undefined) => {
    if (!bay || chosen.length >= 2 || chosen.some((o) => meet(o.cut.pieces, bay.cut.pieces) || facing(o.dir, bay.dir) > 0.7)) return false;
    chosen.push(bay);
    return true;
  };

  if (rows.length) {
    const found = rows.filter((c) => bare(groundOf(yawForward(c.yaw!)))).map((c) => ({ c, bay: best(yawForward(c.yaw!), c) }));
    for (const { bay } of found) add(bay);
    if (!chosen.length && found.length && f.ground?.windowStyle === 'none') {
      const other = round.map((d) => (groundOf(d)?.windowStyle === 'none' ? best(d, found[0].c) : undefined)).filter((x): x is Bay => !!x).sort((p, q) => q.score - p.score);
      add(other[0]);
    }
  } else if (posts(f)) {
    if (bare(f.ground)) {
      const all = round.filter((d) => bare(groundOf(d))).map((d) => best(d)).filter((x): x is Bay => !!x).sort((p, q) => q.score - p.score);
      add(all[0]);
    }
  } else {
    for (const s of sides) if (posts(s.o)) { const g = groundOf(s.d); if (!g || bare(g)) add(best(s.d)); }
  }
  if (!chosen.length) return;

  const out: Building = { ...b, facade: cleared(f) };
  if (b.columns) { out.columns = b.columns.filter((c) => !rows.includes(c)); if (!out.columns.length) delete out.columns; }
  if (b.parts) out.parts = b.parts.map((p) => (p?.facade ? { ...p, facade: cleared(p.facade) } : p));
  for (const q of m.masses) q.facade = cleared(q.facade);
  m.b = out;
  for (const c of chosen) aprons.set(c.cut.pieces[0], c.apron);
  planned.set(out, chosen.map((c) => c.cut));
}

interface Cell { s: number; front: number; deep: number; mi: number; ok: boolean;   lane: number }

function survey(city: City, m: Model, ents: Entrance[]) {
  const b = m.b, R = Math.hypot(m.box.maxX - m.box.minX, m.box.maxZ - m.box.minZ) / 2;
  const body = m.masses.map((q, mi) => ({ q, mi, edges: edgesOf(q.poly[0]) })).filter(({ q }) => q.grounded && q.area >= 3 && !isOpen(q));
  const solid = (q: Mass) => q.y1 - q.y0 >= 7 && !MINOR.test(q.kind);
  const at = (p: XZ) => body.find(({ q }) => inMass(q, p[0], p[1]))?.mi ?? -1;
  const others = city.near(m.c[0], m.c[1], R + REACH).filter((o) => o !== m && o.arch !== 'canopy');
  const blocked = (p: XZ) => others.some((o) => p[0] > o.box.minX && p[0] < o.box.maxX && p[1] > o.box.minZ && p[1] < o.box.maxZ && o.masses.some((q) => q.y0 < m.base + 3 && inMass(q, p[0], p[1])));
  const drives = city.geo.roadsNear(m.c[0], m.c[1], R + 20, (r: Road) => isDrivable(r) && !r.bridge && !r.tunnel).map((h) => h.road);
  const doors = ents.filter((e) => Array.isArray(e.at) && !vehicle(e));
  const G = groundsOf(city.geo), B = m.box, M = REACH + 4;
  const close = (x0: number, z0: number, x1: number, z1: number) => x1 > B.minX - M && x0 < B.maxX + M && z1 > B.minZ - M && z0 < B.maxZ + M;
  const lots = G.lots.filter(({ box: o }) => close(o.minX, o.minZ, o.maxX, o.maxZ));
  const standing: XZ[] = [];
  for (const p of G.props) {
    const l = p.points?.length ? p.points : [p.at];
    if (l.length === 1) { if (close(l[0][0], l[0][1], l[0][0], l[0][1])) standing.push(l[0]); continue; }
    for (let i = 1; i < l.length; i++) {
      const [x0, z0] = l[i - 1], [x1, z1] = l[i];
      if (!close(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1))) continue;
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.5));
      for (let k = 0; k <= n; k++) standing.push([x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n]);
    }
  }
  const storey = num(b.groundFloorHeight, 2.4, 6) ?? num(b.floorHeight, 2.4, 6) ?? 3;

  return (dir: XZ, row?: Columns): Bay | undefined => {
    const walls = body.flatMap(({ q, mi, edges }) => edges.filter((e) => e.nx * dir[0] + e.nz * dir[1] > 0.9).map((e) => ({ q, mi, e })));
    if (!walls.length) return;
    const E = walls.reduce((p, q) => (q.e.len > p.e.len ? q : p)).e;
    let s0 = Infinity, s1 = -Infinity, o1 = -Infinity;
    for (const { q } of body) for (const p of q.poly[0]) { const s = along(E, p); s0 = Math.min(s0, s); s1 = Math.max(s1, s); o1 = Math.max(o1, ahead(E, p)); }

    const driveAhead = (s: number, o: number, service: boolean) => {
      let near = Infinity;
      for (const r of drives) {
        if ((r.kind === 'service') !== service) continue;
        for (let i = 1; i < r.points.length; i++) {
          const a = r.points[i - 1], c = r.points[i], u = along(E, a) - s, v = along(E, c) - s;
          if ((u > 0) === (v > 0)) continue;
          const d = ahead(E, a) + ((ahead(E, c) - ahead(E, a)) * u) / (u - v) - o - (r.width > 0 ? r.width / 2 : 2);
          if (d > -3) near = Math.min(near, Math.max(0, d));
        }
      }
      return near;
    };
    const inLot = ([x, z]: XZ) => lots.some(({ poly, box: k }) => x >= k.minX && x <= k.maxX && z >= k.minZ && z <= k.maxZ && inPolygon(poly, x, z));
    const here = standing.map((p) => [along(E, p), ahead(E, p)]);
    const wayOut = (s: number, o: number) => {
      let d = driveAhead(s, o, true);
      if (lots.length) for (let t = 0.25; t < Math.min(d, REACH); t += 0.5) if (inLot(pt2(E, s, o + t))) { d = t < 0.5 ? 0 : t; break; }
      if (d > REACH || driveAhead(s, o, false) < d) return Infinity;
      for (let t = 0.5; t < d; t += 1) { const p = pt2(E, s, o + t); if (blocked(p) || at(p) >= 0) return Infinity; }
      if (here.some(([u, v]) => Math.abs(u - s) < 1.2 && v > o + 0.3 && v < o + d + 0.3)) return Infinity;
      return d;
    };

    const keep: [number, number][] = [], aside: XZ[] = [];
    for (const e of doors) {
      const [dx, dz] = yawForward(e.yaw), s = along(E, e.at), half = Math.max(2.2, (e.width ?? 1.2) / 2 + (/porch|canopy|portico/.test(e.treatment ?? '') ? 2.4 : 1.5));
      if (dx * E.nx + dz * E.nz > 0.5) keep.push([s - half, s + half]); else aside.push([e.at[0] - dx, e.at[1] - dz]);
    }
    for (const p of arr(b.panels)) {
      const d = p.side ? compass(p.side) : Number.isFinite(p.yaw) ? yawForward(p.yaw!) : undefined;
      if (!d || d[0] * E.nx + d[1] * E.nz < 0.7 || (p.storeys?.[0] ?? 1) > 1 || (p.heights?.[0] ?? 0) > 2) continue;
      if (p.span) keep.push([s0 + (s1 - s0) * p.span[0], s0 + (s1 - s0) * p.span[1]]);
    }
    const held = union(keep);

    const cells: (Cell | undefined)[] = [], n = Math.floor((s1 - s0) / STEP);
    for (let i = 0; i < n; i++) {
      const s = s0 + (i + 0.5) * STEP;
      let hit: (typeof walls)[number] | undefined, front = -Infinity;
      for (const k of walls) {
        const a = along(E, k.e.a), c = along(E, k.e.b);
        if (s < Math.min(a, c) || s > Math.max(a, c)) continue;
        const o = ahead(E, k.e.a) + ((ahead(E, k.e.b) - ahead(E, k.e.a)) * (s - a)) / (c - a);
        if (o > front && at(pt2(E, s, o + 0.3)) < 0) { front = o; hit = k; }
      }
      if (!hit) { cells.push(undefined); continue; }
      let deep = 0.25;
      for (; deep < 16; deep += 0.5) { const k = at(pt2(E, s, front - deep)); if (k < 0 || !solid(m.masses[k])) break; }
      const ok = solid(hit.q) && deep >= LEAST + 2.5 && ![0.5, 1.5, 3].some((d) => blocked(pt2(E, s, front + d)));
      cells.push({ s, front, deep, mi: hit.mi, ok, lane: wayOut(s, front) });
    }

    let out: Bay | undefined;
    const many = new Set(cells.filter((c) => c?.ok).map((c) => c!.mi)).size > 1;
    for (let i = 0; i < n;) {
      const c0 = cells[i];
      if (!c0?.ok) { i++; continue; }
      let j = i + 1, lo = c0.front, hi = c0.front;
      for (; j < n; j++) {
        const c = cells[j];
        if (!c?.ok || c.mi !== c0.mi || Math.max(hi, c.front) - Math.min(lo, c.front) > JOG) break;
        lo = Math.min(lo, c.front); hi = Math.max(hi, c.front);
      }
      const run = cells.slice(i, j) as Cell[], first = i, last = j;
      i = j;
      const q = m.masses[c0.mi];
      const ends = (c: Cell | undefined) => !c || c.front < lo - 3;
      const lip = (k: number, step: number) => {
        const out: Cell[] = [];
        for (; !ends(cells[k]); k += step) {
          const c = cells[k]!;
          if (c.ok || c.mi !== c0.mi || Math.abs(c.front - hi) > 1 || out.length * STEP >= LIP || [0.5, 1.5, 3].some((d) => blocked(pt2(E, c.s, c.front + d)))) return undefined;
          out.push(c);
        }
        return out;
      };
      const lipA = lip(first - 1, -1), lipZ = lip(last, 1), openA = !!lipA, openZ = !!lipZ;
      const A = (lipA?.at(-1) ?? c0).s - STEP / 2, Z = (lipZ?.at(-1) ?? run[run.length - 1]).s + STEP / 2;
      for (let [a, z] of outside(A, Z, held)) {
        const all = [...[...(lipA ?? [])].reverse(), ...run, ...(lipZ ?? [])].filter((c) => c.s > a && c.s < z);
        let best0 = 0, bestN = 0;
        for (let k = 0, n0 = 0; k < all.length; k++) {
          n0 = all[k].lane < Infinity ? n0 + 1 : 0;
          if (n0 > bestN) { bestN = n0; best0 = k - n0 + 1; }
        }
        if (!bestN) continue;
        if (best0 > 0) a = all[best0].s - STEP / 2;
        if (best0 + bestN < all.length) z = all[best0 + bestN - 1].s + STEP / 2;
        if (z - a > WIDEST) { if (driveAhead(a + 3, hi, true) <= driveAhead(z - 3, hi, true)) z = a + WIDEST; else a = z - WIDEST; }
        const W = z - a, part = run.filter((c) => c.s > a && c.s < z), lips = [...(lipA ?? []), ...(lipZ ?? [])].filter((c) => c.s > a && c.s < z);
        if (W < 5.5 || !part.length) continue;
        const inner = Math.min(...part.map((c) => c.front)), outer = Math.max(...part.map((c) => c.front));
        const room = Math.min(...part.map((c) => c.deep - (c.front - inner))), gr = b.facade!.ground, wide = (gr?.windowWidth ?? 0) >= 5;
        const depth = Math.min(wide ? Math.min(10, room / 2 - 0.1) : DEPTH, room - 2.5);
        if (depth < LEAST) continue;
        const back = inner - depth, mid = (a + z) / 2;
        if (lips.some((c) => c.front - c.deep < back)) continue;

        const lane = part.reduce((t, c) => t + c.lane, 0) / part.length;

        const gs = [a + 0.5, mid, z - 0.5].flatMap((s) => [city.groundY(...pt2(E, s, outer + 0.5)), city.groundY(...pt2(E, s, back + 0.5))]);
        const floor = Math.min(...gs), g = Math.max(...gs);
        const want = num(row?.height, 2.4, 3.2) ?? Math.max(2.5, Math.min(3, storey - 0.3));
        const top = Math.max(g + 2.3, Math.max(q.y0, floor) + want);
        if (top > q.y0 + storey + 0.4 || top > q.y1 - 3) continue;

        const freeA = openA && a - A < 1, freeZ = openZ && Z - z < 1, ca = freeA ? A - 1 : a, cz = freeZ ? Z + 1 : z;
        const ks = [piece([pt2(E, ca, outer + 2), pt2(E, cz, outer + 2), pt2(E, cz, back), pt2(E, ca, back)])];
        if (aside.some((p) => inPiece(ks[0], p[0], p[1], 1.5))) continue;
        const face = [...part, ...lips], frontAt = (s: number) => face.reduce((p, c) => (Math.abs(c.s - s) < Math.abs(p.s - s) ? c : p)).front;
        const pa = a + (freeA ? 0.45 : 0), pz = z - (freeZ ? 0.45 : 0), spans = pz - pa < SPLIT ? 1 : Math.max(freeA || freeZ ? 1 : 2, Math.ceil((pz - pa) / 5.8 - 0.1));
        const feet: XZ[] = [];
        for (let k = freeA ? 0 : 1; k <= (freeZ ? spans : spans - 1); k++) {
          const s = pa + ((pz - pa) * k) / spans, p = pt2(E, s, Math.min(frontAt(s - 0.4), frontAt(s + 0.4)) - 0.45);
          if (inPolygon(q.poly, p[0], p[1])) feet.push(p);
        }
        const postSurf = row ? material(row.material, row.color, CONC) : wide && gr?.color ? material(gr.material, gr.color, CONC) : CONC;

        let score = Math.min(W, 24) * 0.6 - lane * 0.6 - (inner < o1 - 4 ? 4 : 0);
        if (many && /connector|link/.test(q.kind)) score += 20;
        if (out && score <= out.score) continue;
        const more = body.filter(({ q: o, mi }) => mi !== c0.mi && solid(o) && cover(o.poly, ks).reduce((t, r) => t + Math.abs(ringArea(r)), 0) > 1).map(({ mi }) => mi);
        const cols: Apron['cols'] = [], nc = Math.max(1, Math.ceil(W / 2));
        for (let k = 0; k <= nc; k++) {
          const s = a + (W * k) / nc, c = face.reduce((p, q2) => (Math.abs(q2.s - s) < Math.abs(p.s - s) ? q2 : p));
          cols.push({ s, o0: c.front - 0.2, o1: c.front + c.lane + LAP });
        }
        const [mx, mz] = pt2(E, mid, outer);
        out = { dir, score, apron: { owner: `tuck:${m.id}:${mx.toFixed(1)},${mz.toFixed(1)}`, e: E, back, cols }, cut: { mi: c0.mi, more, top, floor, pieces: ks, posts: feet, postSurf, len: depth } };
      }
    }
    return out;
  };
}
